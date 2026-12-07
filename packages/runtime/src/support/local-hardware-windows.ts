import { execFile } from 'node:child_process';
import path from 'node:path';
import type { HardwareLine } from './local-hardware.js';

/**
 * What radio hardware is plugged into this Windows computer (0.7.9): RTL-SDR sticks and USB serial
 * ports (a Meshtastic radio). The Windows counterpart of the Linux sysfs scan, for Diagnostics.
 *
 * Windows keeps its device list in the Plug and Play manager; Node cannot read it, so one fixed
 * query runs in Windows PowerShell (no inputs, no shell, no profile), only when Diagnostics is
 * opened: the USB devices' names, IDs, driver service and problem code. Nothing is opened, claimed
 * or changed, and no network is asked.
 */

export interface PnpDevice {
  name?: string | null;
  id?: string | null;
  service?: string | null;
  problem?: number | null;
}

const QUERY = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "$d = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPDeviceID -like 'USB*' -or $_.PNPDeviceID -like 'FTDIBUS*' -or $_.Name -match '\\(COM\\d+\\)' } |",
  '  ForEach-Object { [pscustomobject]@{ name = $_.Name; id = $_.PNPDeviceID; service = $_.Service; problem = $_.ConfigManagerErrorCode } })',
  'ConvertTo-Json -InputObject $d -Compress -Depth 2',
].join('\n');

/** USB-serial bridges seen on ESP32 LoRa boards (as in the Linux scan). */
const BRIDGES: ReadonlyMap<string, string> = new Map([
  ['10c4:ea60', 'Silicon Labs CP210x USB-serial'],
  ['1a86:55d4', 'WCH CH9102 USB-serial'],
  ['1a86:7523', 'WCH CH340 USB-serial'],
  ['303a:1001', 'Espressif ESP32-S3 native USB'],
]);

function usbId(id: string): string | undefined {
  const m = /VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(id);
  return m ? `${m[1]}:${m[2]}`.toLowerCase() : undefined;
}

/** Diagnostics lines from the device list: what is there and, where it cannot work yet, the fix. */
export function windowsHardwareLines(devices: readonly PnpDevice[]): HardwareLine[] {
  const lines: HardwareLine[] = [];
  const rtl = devices.filter((d) => /^(0bda:2838|0bda:2832)$/.test(usbId(d.id ?? '') ?? ''));
  // A stick is one USB device, with its interfaces (…&MI_00) listed beside it.
  const sticks = rtl.filter((d) => !/&MI_\d\d/i.test(d.id ?? ''));
  const count = Math.max(sticks.length, rtl.length ? 1 : 0);
  if (!count) lines.push({ id: 'rtl-sdr', status: 'not-configured', message: 'no RTL-SDR (RTL2832U) plugged in' });
  else {
    const services = rtl.map((d) => (d.service ?? '').toLowerCase());
    const what = `${count === 1 ? 'an RTL-SDR' : `${count} RTL-SDRs`} (RTL2832U)`;
    if (services.includes('winusb'))
      lines.push({
        id: 'rtl-sdr',
        status: 'running',
        message: `${what} with the WinUSB driver: ready for SDR++, dump1090 and AIS-catcher. Aircraft appear in Sources → Local ADS-B receiver once dump1090 runs`,
      });
    else if (services.some((s) => /rtl|bda/.test(s)))
      lines.push({
        id: 'rtl-sdr',
        status: 'error',
        message: `${what} held by Windows' TV-tuner driver, so no SDR program can open it. Run Zadig, Options → List All Devices, choose "Bulk-In, Interface (Interface 0)", driver WinUSB, Replace Driver`,
      });
    else
      lines.push({
        id: 'rtl-sdr',
        status: 'error',
        message: `${what} without a driver. Run Zadig, Options → List All Devices, choose "Bulk-In, Interface (Interface 0)", driver WinUSB, Install Driver`,
      });
  }
  for (const d of devices) {
    const com = /\((COM\d{1,3})\)/.exec(d.name ?? '')?.[1];
    if (!com) continue;
    const id = usbId(d.id ?? '');
    const bridge = id ? BRIDGES.get(id) : undefined;
    const name = (d.name ?? com).replace(/\s*\(COM\d{1,3}\)\s*$/, '');
    const problem = d.problem && d.problem !== 0;
    lines.push({
      id: `serial:${com}`,
      status: problem ? 'error' : 'running',
      message: problem
        ? `${com}: ${name} has a driver problem (code ${d.problem}). Reinstall its driver (CP210x or CH9102 from the chip maker), then replug`
        : `${com}: ${bridge ?? name}${bridge && name !== bridge ? ` ("${name}")` : ''}. If it is a Meshtastic radio: Sources → Meshtastic mesh → Node plugged in by USB: ${com}`,
    });
  }
  return lines;
}

/** Runs the device query in Windows PowerShell. */
export function readWindowsDevices(timeoutMs = 20_000): Promise<PnpDevice[]> {
  const root = process.env['SystemRoot'] || 'C:\\Windows';
  const exe = path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const encoded = Buffer.from(QUERY, 'utf16le').toString('base64');
  return new Promise((resolve, reject) =>
    execFile(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          const parsed: unknown = JSON.parse(String(stdout).trim() || '[]');
          resolve((Array.isArray(parsed) ? parsed : [parsed]) as PnpDevice[]);
        } catch (e) {
          reject(e);
        }
      },
    ),
  );
}

let last: { at: number; lines: Promise<HardwareLine[]> } | undefined;

/**
 * The lines for Diagnostics. The query takes a few seconds (PowerShell starting, the device list),
 * so one result serves every request for 30 s; a failed one is not kept.
 */
export function scanWindowsHardware(
  read: () => Promise<PnpDevice[]> = readWindowsDevices,
  now: () => number = Date.now,
): Promise<HardwareLine[]> {
  if (read !== readWindowsDevices) return read().then(windowsHardwareLines);
  if (last && now() - last.at < 30_000) return last.lines;
  const lines = read().then(windowsHardwareLines);
  last = { at: now(), lines };
  lines.catch(() => {
    if (last?.lines === lines) last = undefined;
  });
  return lines;
}
