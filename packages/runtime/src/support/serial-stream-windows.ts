import { elapsedMs } from '@opcb/world-model';
import { spawn } from 'node:child_process';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { ProviderError, type ByteStreamEvents, type ByteStreamHandle } from '@opcb/provider-sdk';

/**
 * A USB serial port on Windows (ADR-003 amendment 2026-12-06): a Meshtastic node plugged in by
 * cable, as `COM<n>`. Node has no serial API of its own and OP-CB takes no native module for one,
 * so the port is opened by Windows' own .NET serial class (System.IO.Ports.SerialPort, in every
 * Windows 10 and 11) inside one fixed program, Windows PowerShell, started with its script as an
 * argument list (no shell, no script file, no profile). That process does nothing but pass bytes:
 * the port's bytes to its standard output, its standard input to the port. It ends when OP-CB
 * closes its input or the device goes away.
 *
 * Only the port the operator named is opened, and only a `COM<n>` name: nothing is scanned. DTR
 * and RTS are held off, so opening and closing the port do not reset an ESP32 board (its auto-reset
 * circuit drives EN and IO0 from those lines). The same caps as every byte stream: reads capped per
 * second (the rest dropped and counted), writes small and rare.
 */

export const WINDOWS_SERIAL_PORT = /^COM([1-9]\d{0,2})$/i;

/** The bridge's own process, or a stand-in in tests. */
export interface SerialBridge {
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  kill(): boolean;
  on(event: 'exit', listener: (code: number | null) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
}

export interface WindowsSerialOptions {
  maxBytesPerSecond: number;
  maxWriteBytes: number;
  maxWritesPerMinute: number;
  /** Tests: start a stand-in for the bridge. */
  startBridge?: (port: string, baudRate: number) => SerialBridge;
  /** How long the port may take to open (default 15 s; PowerShell is slow to start). */
  openTimeoutMs?: number;
}

/**
 * The bridge script. Its only inputs are a `COM<n>` name and a baud rate from the allowed list,
 * both checked before they are put in. Status goes to standard error as `OPCB:` lines; standard
 * output carries the port's bytes and nothing else.
 */
export function bridgeScript(port: string, baudRate: number): string {
  if (!WINDOWS_SERIAL_PORT.test(port) || !Number.isInteger(baudRate)) throw new Error('bad serial bridge arguments');
  return [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    'function Say([string]$m) { [Console]::Error.WriteLine("OPCB:" + $m); [Console]::Error.Flush() }',
    `$p = New-Object System.IO.Ports.SerialPort('${port.toUpperCase()}', ${baudRate}, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)`,
    '$p.Handshake = [System.IO.Ports.Handshake]::None',
    '$p.DtrEnable = $false',
    '$p.RtsEnable = $false',
    '$p.ReadBufferSize = 262144',
    'try { $p.Open() } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Say ("FAIL " + $e.GetType().Name + " " + $e.Message); exit 3 }',
    "Say 'OPEN'",
    '$out = [Console]::OpenStandardOutput()',
    '$in = [Console]::OpenStandardInput()',
    '$ib = New-Object byte[] 4096',
    '$pb = New-Object byte[] 65536',
    '$pending = $in.BeginRead($ib, 0, $ib.Length, $null, $null)',
    'try {',
    '  while ($true) {',
    "    if (-not $p.IsOpen) { throw 'the port closed' }",
    '    $n = $p.BytesToRead',
    '    if ($n -gt 0) { $r = $p.Read($pb, 0, [Math]::Min($n, $pb.Length)); $out.Write($pb, 0, $r); $out.Flush() }',
    '    if ($pending.IsCompleted) {',
    '      $k = $in.EndRead($pending)',
    '      if ($k -le 0) { break }',
    '      $p.Write($ib, 0, $k)',
    '      $pending = $in.BeginRead($ib, 0, $ib.Length, $null, $null)',
    '    } elseif ($n -le 0) { Start-Sleep -Milliseconds 10 }',
    '  }',
    '} catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Say ("GONE " + $e.Message); try { $p.Close() } catch {}; exit 4 }',
    'try { $p.Close() } catch {}',
    'exit 0',
  ].join('\n');
}

function startPowerShell(port: string, baudRate: number): SerialBridge {
  const root = process.env['SystemRoot'] || 'C:\\Windows';
  const exe = path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const encoded = Buffer.from(bridgeScript(port, baudRate), 'utf16le').toString('base64');
  return spawn(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  }) as unknown as SerialBridge;
}

/** Why a port would not open, in the words an operator can act on. */
export function windowsOpenFailure(port: string, detail: string): ProviderError {
  if (/UnauthorizedAccess|denied/i.test(detail))
    return new ProviderError(
      'OFFLINE',
      `${port} is in use by another program (close the Meshtastic web app, CLI or any serial monitor)`,
      { retryAfterMs: 10_000 },
    );
  if (/does not exist|FileNotFound|not found|cannot find|IOException.*(port|file)/i.test(detail))
    return new ProviderError('OFFLINE', `nothing is plugged in at ${port}`, { retryAfterMs: 5000 });
  return new ProviderError('OFFLINE', `${port}: ${detail.trim() || 'the port would not open'}`, {
    retryAfterMs: 10_000,
  });
}

export async function openWindowsSerialStream(
  target: { path: string; baudRate: number },
  events: ByteStreamEvents,
  o: WindowsSerialOptions,
): Promise<ByteStreamHandle> {
  const port = target.path.trim().toUpperCase();
  let bridge: SerialBridge;
  try {
    bridge = (o.startBridge ?? startPowerShell)(port, target.baudRate);
  } catch (err) {
    throw new ProviderError(
      'UNSUPPORTED',
      `Windows PowerShell could not be started to open ${port} (${err instanceof Error ? err.message : String(err)})`,
      { retryable: false },
    );
  }

  // Status lines on standard error: OPEN, then GONE <why> if the device goes; FAIL <why> instead
  // of OPEN when it will not open. Anything else there is kept for the error message.
  let status = '';
  let lastWords = '';
  const statusWaiters: Array<() => void> = [];
  bridge.stderr.setEncoding?.('utf8');
  bridge.stderr.on('data', (chunk: string | Buffer) => {
    status += String(chunk);
    let nl = status.indexOf('\n');
    while (nl >= 0) {
      const line = status.slice(0, nl).trim();
      status = status.slice(nl + 1);
      if (line) lastWords = line.startsWith('OPCB:') ? line.slice(5) : lastWords || line;
      statusWaiters.splice(0).forEach((w) => w());
      nl = status.indexOf('\n');
    }
  });

  let exited = false;
  let exitCode: number | null = null;
  bridge.on('exit', (c) => {
    exited = true;
    exitCode = c;
    statusWaiters.splice(0).forEach((w) => w());
  });
  bridge.on('error', (err) => {
    exited = true;
    lastWords = lastWords || `FAIL ${err.message}`;
    statusWaiters.splice(0).forEach((w) => w());
  });

  // Wait for OPEN (or a failure, or the bridge ending) before handing the stream over.
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      bridge.kill();
      reject(
        new ProviderError(
          'OFFLINE',
          `${port} did not open within ${Math.round((o.openTimeoutMs ?? 15_000) / 1000)} s`,
          { retryAfterMs: 10_000 },
        ),
      );
    }, o.openTimeoutMs ?? 15_000);
    const check = () => {
      if (lastWords === 'OPEN') {
        clearTimeout(timer);
        resolve();
      } else if (lastWords.startsWith('FAIL') || exited) {
        clearTimeout(timer);
        if (!exited) bridge.kill();
        const why = lastWords.replace(/^FAIL\s*/, '') || `the bridge ended (${exitCode ?? 'no code'})`;
        reject(windowsOpenFailure(port, why));
      } else statusWaiters.push(check);
    };
    check();
  });

  let closed = false;
  let closedByUs = false;
  let dropped = 0;
  let readWindowStart = Date.now();
  let readInWindow = 0;
  const writes: number[] = [];
  const finish = (why: string, error?: ProviderError) => {
    if (closed) return;
    closed = true;
    try {
      bridge.stdin.end();
    } catch {
      /* already gone */
    }
    // If it has not ended within two seconds of its input closing, it is stopped.
    if (!exited) setTimeout(() => !exited && bridge.kill(), 2000).unref?.();
    setImmediate(() => {
      if (error && !closedByUs) events.onError?.(error);
      events.onClose?.(closedByUs ? 'closed' : why);
    });
  };

  bridge.stdout.on('data', (chunk: Buffer) => {
    if (closed) return;
    const now = Date.now();
    if (elapsedMs(now, readWindowStart) >= 1000) {
      readWindowStart = now;
      readInWindow = 0;
    }
    const room = Math.max(0, o.maxBytesPerSecond - readInWindow);
    const take = Math.min(room, chunk.length);
    readInWindow += take;
    dropped += chunk.length - take;
    if (take > 0) events.onData(new Uint8Array(chunk.buffer, chunk.byteOffset, take).slice());
  });
  bridge.on('exit', () =>
    finish(
      'the device went away',
      new ProviderError('OFFLINE', `${port}: ${lastWords.replace(/^GONE\s*/, '') || 'the port closed'} (unplugged?)`),
    ),
  );
  bridge.stdin.on('error', () => finish('the device went away'));

  return {
    write: (bytes) => {
      if (closed || !(bytes instanceof Uint8Array) || bytes.length === 0) return false;
      if (bytes.length > o.maxWriteBytes) return false;
      const now = Date.now();
      while (writes.length && now - writes[0]! >= 60_000) writes.shift();
      if (writes.length >= o.maxWritesPerMinute) return false;
      writes.push(now);
      bridge.stdin.write(Buffer.from(bytes));
      return true;
    },
    close: () => {
      closedByUs = true;
      finish('closed');
    },
    get dropped() {
      return dropped;
    },
  };
}
