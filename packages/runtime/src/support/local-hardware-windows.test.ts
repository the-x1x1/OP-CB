import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanWindowsHardware, windowsHardwareLines } from './local-hardware-windows.js';

test('hardware (Windows): a T-Beam on COM5 and an RTL-SDR with the WinUSB driver', async () => {
  const lines = await scanWindowsHardware(async () => [
    {
      name: 'USB-Enhanced-SERIAL CH9102 (COM5)',
      id: 'USB\\VID_1A86&PID_55D4\\5434012345',
      service: 'CH343SER_A64',
      problem: 0,
    },
    { name: 'Bulk-In, Interface', id: 'USB\\VID_0BDA&PID_2838&MI_00\\6&1234&0&0000', service: 'WinUSB', problem: 0 },
    { name: 'USB Composite Device', id: 'USB\\VID_0BDA&PID_2838\\00000001', service: 'usbccgp', problem: 0 },
    { name: 'USB Input Device', id: 'USB\\VID_046D&PID_C52B\\5&1', service: 'HidUsb', problem: 0 },
  ]);
  const rtl = lines.find((l) => l.id === 'rtl-sdr')!;
  assert.equal(rtl.status, 'running');
  assert.match(rtl.message, /^an RTL-SDR \(RTL2832U\) with the WinUSB driver/);
  const port = lines.find((l) => l.id === 'serial:COM5')!;
  assert.equal(port.status, 'running');
  assert.match(port.message, /^COM5: WCH CH9102 USB-serial .*Node plugged in by USB: COM5$/);
  assert.equal(lines.length, 2, 'a mouse is not listed');
});

test('hardware (Windows): a stick without WinUSB names Zadig; a port with a driver problem says so', () => {
  const none = windowsHardwareLines([
    { name: 'Bulk-In, Interface', id: 'USB\\VID_0BDA&PID_2838&MI_00\\6&1', service: null, problem: 28 },
    { name: 'USB Composite Device', id: 'USB\\VID_0BDA&PID_2838\\1', service: 'usbccgp', problem: 0 },
  ]);
  assert.equal(none[0]!.status, 'error');
  assert.match(none[0]!.message, /without a driver\. Run Zadig/);
  const tv = windowsHardwareLines([{ name: 'RTL2832UUSB', id: 'USB\\VID_0BDA&PID_2838\\1', service: 'RTL2832UBDA' }]);
  assert.match(tv[0]!.message, /TV-tuner driver/);
  const bad = windowsHardwareLines([
    { name: 'Silicon Labs CP210x USB to UART Bridge (COM3)', id: 'USB\\VID_10C4&PID_EA60\\0001', problem: 10 },
  ]);
  assert.equal(bad.find((l) => l.id === 'serial:COM3')!.status, 'error');
  assert.deepEqual(
    windowsHardwareLines([]).map((l) => l.message),
    ['no RTL-SDR (RTL2832U) plugged in'],
  );
});
