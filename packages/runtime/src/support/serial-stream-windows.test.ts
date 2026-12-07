import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { ProviderError } from '@opcb/provider-sdk';
import { openSerialStream } from './serial-stream.js';
import { WINDOWS_SERIAL_PORT, bridgeScript, windowsOpenFailure, type SerialBridge } from './serial-stream-windows.js';

const caps = { maxBytesPerSecond: 256 * 1024, maxWriteBytes: 1024, maxWritesPerMinute: 60 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const start = Date.now();
  while (!check() && Date.now() - start < ms) await wait(10);
}

/** A stand-in for the PowerShell bridge: what it would print, and what it was sent. */
class FakeBridge extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  sent: number[] = [];
  killed = false;
  constructor() {
    super();
    this.stdin.on('data', (b: Buffer) => this.sent.push(...b));
    this.stdin.on('finish', () => setImmediate(() => this.emit('exit', 0)));
  }
  say(line: string) {
    this.stderr.write(`OPCB:${line}\n`);
  }
  kill() {
    this.killed = true;
    setImmediate(() => this.emit('exit', null));
    return true;
  }
}

test('serial (Windows): only COM port names; the bridge script takes nothing else', () => {
  for (const p of ['COM1', 'COM5', 'com12', 'COM256']) assert.ok(WINDOWS_SERIAL_PORT.test(p), p);
  for (const p of ['COM0', 'COM', 'COM5;calc', "COM5'", 'LPT1', '\\\\.\\COM5', 'COM1234', '/dev/ttyUSB0', ''])
    assert.ok(!WINDOWS_SERIAL_PORT.test(p), p);
  assert.throws(() => bridgeScript("COM5'); calc; ('", 115200));
  const script = bridgeScript('com5', 115200);
  assert.match(script, /SerialPort\('COM5', 115200,/);
  assert.match(script, /\$p\.DtrEnable = \$false/, 'DTR held off: opening does not reset an ESP32');
  assert.match(script, /\$p\.RtsEnable = \$false/);
});

test('serial (Windows): bytes both ways through the bridge, caps kept, unplugging reported', async () => {
  const bridge = new FakeBridge();
  let started: [string, number] | undefined;
  const got: number[] = [];
  let closedWhy: string | undefined;
  let error: ProviderError | undefined;
  const opening = openSerialStream(
    { path: 'com5', baudRate: 115200 },
    { onData: (b) => got.push(...b), onClose: (w) => (closedWhy = w), onError: (e) => (error = e) },
    {
      ...caps,
      platform: 'win32',
      startBridge: (port, baud) => {
        started = [port, baud];
        return bridge as unknown as SerialBridge;
      },
    },
  );
  await wait(20);
  bridge.say('OPEN');
  const handle = await opening;
  assert.deepEqual(started, ['COM5', 115200]);
  bridge.stdout.write(Buffer.from([0x94, 0xc3, 0x00, 0x02, 0x10, 0x01]));
  await until(() => got.length >= 6);
  assert.deepEqual(got, [0x94, 0xc3, 0x00, 0x02, 0x10, 0x01]);
  assert.equal(handle.write(Uint8Array.from([0x94, 0xc3, 0x00, 0x01, 0x18])), true);
  await until(() => bridge.sent.length >= 5);
  assert.deepEqual(bridge.sent, [0x94, 0xc3, 0x00, 0x01, 0x18]);
  assert.equal(handle.write(new Uint8Array(2000)), false, 'a write over the cap is refused');
  bridge.say('GONE The device does not recognize the command.');
  await wait(10);
  bridge.emit('exit', 4);
  await until(() => closedWhy !== undefined);
  assert.equal(closedWhy, 'the device went away');
  assert.equal(error?.code, 'OFFLINE');
  assert.match(error?.message ?? '', /COM5: The device does not recognize the command\. \(unplugged\?\)/);
  assert.equal(handle.write(Uint8Array.from([1])), false, 'nothing is written after it went away');
});

test('serial (Windows): a port that will not open says why; closing ourselves reports "closed"', async () => {
  const busy = new FakeBridge();
  const opening = openSerialStream(
    { path: 'COM5', baudRate: 115200 },
    { onData: () => undefined },
    { ...caps, platform: 'win32', startBridge: () => busy as unknown as SerialBridge },
  );
  busy.say("FAIL UnauthorizedAccessException Access to the port 'COM5' is denied.");
  await assert.rejects(
    opening,
    (e: ProviderError) => e.code === 'OFFLINE' && /in use by another program/.test(e.message),
  );
  assert.match(
    windowsOpenFailure('COM9', "IOException The port 'COM9' does not exist.").message,
    /nothing is plugged in at COM9/,
  );

  const ok = new FakeBridge();
  const reasons: string[] = [];
  const p = openSerialStream(
    { path: 'COM3', baudRate: 115200 },
    { onData: () => undefined, onClose: (w) => reasons.push(String(w)) },
    { ...caps, platform: 'win32', startBridge: () => ok as unknown as SerialBridge },
  );
  ok.say('OPEN');
  const handle = await p;
  handle.close();
  assert.deepEqual(reasons, [], 'not while the caller is still inside close()');
  await until(() => reasons.length > 0);
  assert.deepEqual(reasons, ['closed']);
});
