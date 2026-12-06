import {
  EVENT_CHANNELS,
  REQUEST_CHANNELS,
  IPC_PREFIX,
  wireChannel,
  isIpcError,
  type EventChannel,
  type IpcError,
  type RequestChannel,
  type WorldEvents,
} from '@opcb/ipc-contract';
import type { RequestContext, RequestHandlers, WorldRuntime } from '@opcb/runtime';
import { formatIssues, systemClock, type Clock } from '@opcb/world-model';
import { RateLimiter, redactText, silentLogger, type Logger } from '@opcb/core';
import { ProviderError } from '@opcb/provider-sdk';
import { REQUEST_SCHEMAS, schemaFor } from './ipc-schemas.js';
import { okEnvelope, errorEnvelope, type IpcResultEnvelope } from '../shared/ipc-envelope.js';
import { responseToWire, toWire, worldDeltaWireParts } from '../shared/event-wire.js';

/** The slice of Electron's ipcMain / webContents the router needs (tests inject fakes). */
export interface IpcInvokeEventLike {
  sender: { readonly id: number };
  senderFrame?: { readonly url: string } | null;
}
export interface IpcMainLike {
  handle(
    channel: string,
    listener: (event: IpcInvokeEventLike, ...args: unknown[]) => Promise<unknown> | unknown,
  ): void;
  removeHandler(channel: string): void;
}
export interface WindowSinkLike {
  readonly id: number;
  send(channel: string, ...args: unknown[]): void;
  isDestroyed(): boolean;
}

export interface IpcRateLimitRule {
  prefix: string;
  max: number;
  windowMs: number;
}

export const DEFAULT_RATE_LIMITS: readonly IpcRateLimitRule[] = Object.freeze([
  { prefix: 'credentials.', max: 10, windowMs: 60_000 },
  // Each runs scrypt (128 MiB, about a third of a second); the store slows wrong ones too.
  { prefix: 'private.unlock', max: 20, windowMs: 60_000 },
  { prefix: 'private.setup', max: 5, windowMs: 60_000 },
  { prefix: 'private.changePassphrase', max: 5, windowMs: 60_000 },
  { prefix: 'app.openExternal', max: 30, windowMs: 60_000 },
  { prefix: 'camera.register', max: 20, windowMs: 60_000 },
  // Each draft is one GET to a host the operator typed; each save writes a file.
  { prefix: 'sources.definitions.draft', max: 10, windowMs: 60_000 },
  { prefix: 'sources.definitions.save', max: 10, windowMs: 60_000 },
  // Each may reach a public geocoder (place-search.ts paces those itself; this caps the page).
  { prefix: 'search.places', max: 30, windowMs: 60_000 },
  // Each starts a worker over up to 25 MB; each asks up to eight overlays' sources.
  { prefix: 'geodata.read', max: 20, windowMs: 60_000 },
  { prefix: 'overlays.valueAt', max: 30, windowMs: 60_000 },
]);

/**
 * Requests that take longer than the usual minute by design. `null`: the request waits on the
 * operator (a file or folder dialog, open as long as they like), and is never timed out here;
 * the work after the choice is the handler's to bound. Timed out at a minute, a dialog left
 * open that long answered "request timed out" and the export or import went on regardless;
 * the local AI test (three minutes) and the radio test (a minute for its report) were cut off
 * before their own limits, and the radio's report of what it did was lost.
 */
export const LONG_REQUEST_TIMEOUTS_MS: Readonly<Partial<Record<RequestChannel, number | null>>> = Object.freeze({
  // Local AI answers in up to 180 s (local-services.ts AI_TIMEOUT_MS), with a margin.
  'ai.test': 200_000,
  // A library question: the search (up to 40 s of looking, then the pages read), then one answer
  // from the model (the same 180 s), with a margin.
  'library.ask': 300_000,
  // The first look at a large library: every book opened once (91 books on a USB drive took
  // about two minutes in 0.7.6, past the usual minute).
  'library.shelf': 300_000,
  // The radio waits 60 s for its delivery report (meshtastic-local TEST_MESSAGE_WAIT_MS).
  'mesh.sendTest': 90_000,
  'collections.export': null,
  'collections.import': null,
  'watchzones.export': null,
  'watchzones.import': null,
  'prep.export': null,
  'offline.installPack': null,
  'offline.installPackTo': null,
  'offline.addVault': null,
  'offline.importPublisher': null,
  'export.objects': null,
  'export.track': null,
  'export.line': null,
  'export.readings': null,
  'diagnostics.export': null,
  'data.moveTo': null,
  'view.capture': null,
  // The private folder's add and save-a-copy open a file dialog.
  'private.add': null,
  'private.export': null,
});

export interface IpcRouterOptions {
  ipcMain: IpcMainLike;
  runtime: WorldRuntime;
  /** Handlers main binds itself (credential store, shell, dialogs, updater) take precedence over the runtime's. */
  overrides?: Partial<RequestHandlers>;
  /** Refuses requests from frames outside the app origin. Default: accept (main sets a real check). */
  isTrustedSender?: (event: IpcInvokeEventLike) => boolean;
  rateLimits?: readonly IpcRateLimitRule[];
  logger?: Logger;
  clock?: Clock;
  /** Per-request timeout; the handler's AbortSignal fires and the renderer gets UNAVAILABLE. */
  requestTimeoutMs?: number;
  /** Channels timed out otherwise (`null`: not at all); default LONG_REQUEST_TIMEOUTS_MS. */
  channelTimeoutsMs?: Readonly<Partial<Record<string, number | null>>>;
}

const GENERIC_INTERNAL_MESSAGE = 'internal error (details are in the application log)';

/** The secret a request carries in the clear, by channel: today only a key being stored. */
function secretIn(channel: string, request: unknown): string | undefined {
  if (channel !== 'credentials.set' || !request || typeof request !== 'object') return undefined;
  const value = (request as { value?: unknown }).value;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** The same failure with `secret` taken out of what it says; what it was caused by is dropped. */
function withoutValue(err: unknown, secret: string): unknown {
  const clean = (text: string) => text.split(secret).join('<redacted>');
  if (typeof err === 'string') return clean(err);
  if (!(err instanceof Error)) return err;
  const copy = new Error(clean(err.message));
  copy.name = err.name;
  for (const key of ['code', 'ipcCode'] as const) {
    const v = (err as unknown as Record<string, unknown>)[key];
    if (v !== undefined) (copy as unknown as Record<string, unknown>)[key] = v;
  }
  if (err instanceof ProviderError)
    return new ProviderError(err.code, clean(err.message), { retryable: err.retryable });
  return copy;
}

/**
 * IpcRouter — the only bridge between renderer requests and the runtime.
 *
 *  - registers exactly the REQUEST_CHANNELS catalogue on ipcMain (nothing else is handled)
 *  - validates every payload against its channel schema before any handler runs
 *  - refuses untrusted senders and rate-limits sensitive channels per window
 *  - maps failures to IpcError {code, message, channel} with no stack traces or secrets
 *  - fans runtime events out to attached windows on EVENT_CHANNELS
 */
export class IpcRouter {
  private readonly logger: Logger;
  private readonly clock: Clock;
  private readonly limiters: Array<{ rule: IpcRateLimitRule; limiter: RateLimiter }>;
  private readonly windows = new Map<number, WindowSinkLike>();
  private readonly unsubscribers: Array<() => void> = [];
  private registered = false;

  constructor(private readonly opts: IpcRouterOptions) {
    this.logger = opts.logger ?? silentLogger;
    this.clock = opts.clock ?? systemClock;
    this.limiters = (opts.rateLimits ?? DEFAULT_RATE_LIMITS).map((rule) => ({
      rule,
      limiter: new RateLimiter({ windowMs: rule.windowMs, max: rule.max }, this.clock),
    }));
  }

  /** Registers one ipcMain.handle per catalogue channel and subscribes to runtime events. */
  register(): void {
    if (this.registered) return;
    this.registered = true;
    for (const channel of REQUEST_CHANNELS) {
      this.opts.ipcMain.handle(wireChannel(channel), (event, payload) => this.handle(channel, payload, event));
    }
    for (const event of EVENT_CHANNELS) {
      this.unsubscribers.push(
        this.opts.runtime.on(event, (payload, clientId) => this.fanOut(event, payload, clientId)),
      );
    }
  }

  dispose(): void {
    for (const channel of REQUEST_CHANNELS) this.opts.ipcMain.removeHandler(wireChannel(channel));
    for (const off of this.unsubscribers.splice(0)) off();
    this.windows.clear();
    this.registered = false;
  }

  attachWindow(win: WindowSinkLike): () => void {
    this.windows.set(win.id, win);
    return () => {
      this.windows.delete(win.id);
    };
  }

  static clientIdFor(senderId: number): string {
    return `win:${senderId}`;
  }

  /**
   * The handler body, also used directly by tests. `channel` is the logical name; a
   * wire name (with prefix) is accepted and stripped so unknown wire channels are
   * refused identically.
   */
  async handle(channelName: string, payload: unknown, event: IpcInvokeEventLike): Promise<IpcResultEnvelope> {
    const channel = channelName.startsWith(IPC_PREFIX) ? channelName.slice(IPC_PREFIX.length) : channelName;
    const schema = schemaFor(channel);
    if (!schema || !REQUEST_CHANNELS.includes(channel as RequestChannel)) {
      this.logger.warn('ipc: unknown channel refused', {
        channel: String(channel).slice(0, 80),
        sender: event.sender.id,
      });
      return errorEnvelope({ code: 'DENIED', message: 'unknown channel', channel: String(channel).slice(0, 80) });
    }
    if (this.opts.isTrustedSender && !this.opts.isTrustedSender(event)) {
      this.logger.warn('ipc: untrusted sender refused', {
        channel,
        sender: event.sender.id,
        url: redactText(event.senderFrame?.url ?? '').slice(0, 120),
      });
      return errorEnvelope({ code: 'DENIED', message: 'untrusted sender', channel });
    }
    for (const { rule, limiter } of this.limiters) {
      if (channel.startsWith(rule.prefix)) {
        const wait = limiter.tryAcquire(`${rule.prefix}|${event.sender.id}`);
        if (wait > 0) {
          this.logger.warn('ipc: rate limit hit', { channel, sender: event.sender.id, retryInMs: wait });
          return errorEnvelope({
            code: 'DENIED',
            message: `rate limited; retry in ${Math.ceil(wait / 1000)}s`,
            channel,
          });
        }
      }
    }
    const parsed = schema.parse(payload);
    if (!parsed.ok) {
      this.logger.warn('ipc: invalid request', { channel, issues: formatIssues(parsed.issues) });
      return errorEnvelope({ code: 'INVALID_REQUEST', message: formatIssues(parsed.issues), channel });
    }
    const handler = this.resolveHandler(channel as RequestChannel);
    const controller = new AbortController();
    const timeouts: Readonly<Partial<Record<string, number | null>>> =
      this.opts.channelTimeoutsMs ?? LONG_REQUEST_TIMEOUTS_MS;
    const own = timeouts[channel];
    const timeoutMs = own === undefined ? (this.opts.requestTimeoutMs ?? 60_000) : own;
    const timer =
      timeoutMs === null ? undefined : setTimeout(() => controller.abort(new Error('request timed out')), timeoutMs);
    const ctx: RequestContext = { clientId: IpcRouter.clientIdFor(event.sender.id), signal: controller.signal };
    try {
      // A handler that ignores its AbortSignal still cannot hold the renderer's promise open past the timeout.
      const aborted = new Promise<never>((_resolve, reject) =>
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true }),
      );
      const value = await Promise.race([handler(parsed.value, ctx), aborted]);
      return okEnvelope(responseToWire(channel as RequestChannel, value));
    } catch (err) {
      return errorEnvelope(this.toIpcError(err, channel, controller.signal.aborted, secretIn(channel, parsed.value)));
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private resolveHandler(channel: RequestChannel): (request: unknown, ctx: RequestContext) => Promise<unknown> {
    const override = this.opts.overrides?.[channel] as
      ((request: unknown, ctx: RequestContext) => Promise<unknown>) | undefined;
    const base = this.opts.runtime.handlers[channel] as
      ((request: unknown, ctx: RequestContext) => Promise<unknown>) | undefined;
    const fn = override ?? base;
    if (!fn)
      return async () => {
        throw Object.assign(new Error('not implemented'), { ipcCode: 'UNAVAILABLE' as const });
      };
    return fn;
  }

  /** Never leaks stack traces, file paths or secrets to the renderer. */
  private toIpcError(err: unknown, channel: string, timedOut: boolean, secret?: string): IpcError {
    if (timedOut) return { code: 'UNAVAILABLE', message: 'request timed out', channel };
    // The request's own secret (the value of a key being stored), taken out by value: an error
    // from storing it may quote it, under no name a pattern would know it by.
    if (secret) {
      const out = this.toIpcError(withoutValue(err, secret), channel, false);
      return { ...out, message: out.message.split(secret).join('<redacted>') };
    }
    if (isIpcError(err)) return { code: err.code, message: redactText(String(err.message)).slice(0, 300), channel };
    if (err instanceof ProviderError)
      return { code: mapProviderCode(err), message: redactText(err.message).slice(0, 300), channel };
    const hinted =
      err && typeof err === 'object' && 'ipcCode' in err
        ? (err as { ipcCode: IpcError['code']; message?: string })
        : undefined;
    if (hinted)
      return {
        code: hinted.ipcCode,
        message: redactText(String(hinted.message ?? hinted.ipcCode)).slice(0, 300),
        channel,
      };
    this.logger.error('ipc: handler failed', {
      channel,
      error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    });
    return { code: 'INTERNAL', message: GENERIC_INTERNAL_MESSAGE, channel };
  }

  private fanOut<E extends EventChannel>(event: E, payload: WorldEvents[E], clientId: string | undefined): void {
    // Encoded once however many windows receive it (shared/event-wire.ts); a large world
    // delta as several messages.
    if (event === 'world.changed') {
      for (const part of worldDeltaWireParts(payload as WorldEvents['world.changed'])) this.send(event, part, clientId);
      return;
    }
    this.send(event, toWire(event, payload), clientId);
  }

  private send(event: EventChannel, onWire: unknown, clientId: string | undefined): void {
    const wire = wireChannel(event);
    for (const [id, win] of this.windows) {
      if (clientId && clientId !== IpcRouter.clientIdFor(id)) continue;
      if (win.isDestroyed()) {
        this.windows.delete(id);
        continue;
      }
      try {
        win.send(wire, onWire);
      } catch (err) {
        this.logger.warn('ipc: event send failed', {
          event,
          window: id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /** Exposed for tests / diagnostics: the channels with schemas. */
  static channels(): readonly RequestChannel[] {
    return Object.keys(REQUEST_SCHEMAS) as RequestChannel[];
  }
}

function mapProviderCode(err: ProviderError): IpcError['code'] {
  switch (err.code) {
    case 'CANCELLED':
      return 'CANCELLED';
    case 'HOST_NOT_ALLOWED':
    case 'AUTH':
      return 'DENIED';
    case 'NETWORK':
    case 'TIMEOUT':
    case 'DNS':
    case 'HTTP_5XX':
    case 'RATE_LIMITED':
    case 'OFFLINE':
      return 'UNAVAILABLE';
    case 'UNSUPPORTED':
      return 'NOT_FOUND';
    default:
      return 'INTERNAL';
  }
}
