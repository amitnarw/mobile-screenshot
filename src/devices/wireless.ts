import type { CommandRunner, RunningCommand } from "./commandRunner";
import type { ProviderSettings } from "./types";

export type WirelessServiceKind = "pairing" | "connect";

export interface WirelessEndpoint {
  name: string;
  kind: WirelessServiceKind;
  /** host:port as reported by adb mdns services */
  address: string;
}

export interface WirelessScan {
  pairing: WirelessEndpoint[];
  connect: WirelessEndpoint[];
}

export type PairResult =
  | { ok: true; endpoint: string; output: string }
  | {
      ok: false;
      reason: "no-service" | "bad-address" | "failed";
      endpoint?: string;
      output: string;
    };

export interface QrGrid {
  size: number;
  /** Dark modules, true where a square should be drawn. Includes the quiet zone. */
  modules: boolean[][];
}

export interface QrPairingCode {
  size: number;
  /** SVG path of dark squares on a white background. */
  path: string;
}

export type QrPairingResult =
  | { ok: true; output: string }
  | {
      ok: false;
      reason: "cancelled" | "failed";
      message: string;
      output: string;
    };

export interface QrPairingSession {
  stop(): void;
  done: Promise<QrPairingResult>;
}

const PAIRING_SERVICE = "_adb-tls-pairing._tcp";
const CONNECT_SERVICE = "_adb-tls-connect._tcp";
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "g");

/** Parse `adb mdns services` output into pairing and connect endpoints. */
export function parseMdnsServices(output: string): WirelessEndpoint[] {
  const endpoints: WirelessEndpoint[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^list of/i.test(line)) {
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length < 3) {
      continue;
    }
    const name = parts[0];
    const type = parts[1].toLowerCase().replace(/\.$/, "");
    const address = parts[2];
    let kind: WirelessServiceKind | undefined;
    if (type === PAIRING_SERVICE) {
      kind = "pairing";
    } else if (type === CONNECT_SERVICE) {
      kind = "connect";
    }
    if (!kind || !isValidWirelessAddress(address)) {
      continue;
    }
    endpoints.push({ name, kind, address });
  }
  return endpoints;
}

export function splitWirelessEndpoints(services: WirelessEndpoint[]): WirelessScan {
  return {
    pairing: services.filter((s) => s.kind === "pairing"),
    connect: services.filter((s) => s.kind === "connect"),
  };
}

/** Accept host:port, including bracketed IPv6 like [fe80::1]:37000. */
export function isValidWirelessAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  const match = /^(\[[0-9A-Fa-f:]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(trimmed);
  if (!match) {
    return false;
  }
  const port = Number(match[2]);
  return port >= 1 && port <= 65535;
}

export function pairFailureMessage(result: Extract<PairResult, { ok: false }>): string {
  if (result.reason === "no-service") {
    return "No phone is waiting to pair. On your phone, open Wireless debugging, tap Pair device with pairing code, and keep that screen open.";
  }
  if (result.reason === "bad-address") {
    return "That address does not look right. Use the IP address and port shown in the pairing dialog.";
  }
  const text = result.output.toLowerCase();
  if (/wrong password|connection was dropped|protocol fault/.test(text)) {
    return "That code is wrong or expired. Open Pair device with pairing code again for a fresh code and try again.";
  }
  if (/unable to start pairing client/.test(text)) {
    return "Android's pairing service did not start. Open Pair device with pairing code again and keep that screen open.";
  }
  if (/failed to parse address|invalid port/.test(text)) {
    return "That address does not look right. Use the IP address and port shown in the pairing dialog.";
  }
  if (/timed out|timeout/.test(text)) {
    return "The phone did not answer. Keep the pairing screen open and check that both devices are on the same Wi-Fi.";
  }
  if (
    /connection refused|no connection could be made|cannot connect|failed to connect/.test(text)
  ) {
    return "Could not reach the phone. The pairing dialog may have closed, or another Wi-Fi network or VPN is blocking it.";
  }
  if (/enoent|not recognized|not found|no such file/.test(text)) {
    return "Android tools were not found. Install Android SDK Platform-Tools and try again.";
  }
  return (
    result.output.trim() ||
    "Pairing did not work. Open Pair device with pairing code again and try a new code."
  );
}

/** Read the Platform-Tools version from `adb version`, not the old 1.0.41 number. */
export function parseAdbVersion(output: string): [number, number, number] | undefined {
  const match = /^Version\s+(\d+)\.(\d+)\.(\d+)/im.exec(output);
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** `adb pair --qr` arrived in Platform-Tools 37.0.3. */
export function supportsQrPairing(output: string): boolean {
  const version = parseAdbVersion(output);
  if (!version) {
    return false;
  }
  const [major, minor, patch] = version;
  if (major !== 37) {
    return major > 37;
  }
  if (minor !== 0) {
    return minor > 0;
  }
  return patch >= 3;
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE, "");
}

/**
 * Turn the half-block QR that `adb pair --qr` prints into a square module grid.
 * Light modules are foreground blocks and dark modules are spaces.
 */
export function parseTerminalQr(output: string): QrGrid | undefined {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => /^[█▀▄ ]+$/.test(line) && /[█▀▄]/.test(line));
  if (lines.length < 7) {
    return undefined;
  }
  const widths = lines.map((line) => line.length);
  const width = Math.max(...widths);
  if (width < 21) {
    return undefined;
  }
  const completeLines = lines.filter((line) => line.length === width);
  if (completeLines.length !== lines.length || completeLines.length < 7) {
    return undefined;
  }

  const pixels: boolean[][] = [];
  for (const line of completeLines) {
    const top: boolean[] = [];
    const bottom: boolean[] = [];
    for (const char of line) {
      top.push(char === "█" || char === "▀");
      bottom.push(char === "█" || char === "▄");
    }
    pixels.push(top, bottom);
  }

  // Some terminals get an extra dark row at the end to reset the background.
  while (pixels.length > width && pixels[pixels.length - 1].every((light) => !light)) {
    pixels.pop();
  }
  while (pixels.length > width && pixels[0].every((light) => !light)) {
    pixels.shift();
  }
  if (pixels.length !== width) {
    return undefined;
  }

  return {
    size: width,
    modules: pixels.map((row) => row.map((light) => !light)),
  };
}

/** Build one SVG path for all dark modules, joining runs in each row. */
export function qrGridToPath(grid: QrGrid): string {
  const parts: string[] = [];
  for (let y = 0; y < grid.size; y++) {
    const row = grid.modules[y];
    let x = 0;
    while (x < grid.size) {
      if (!row?.[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < grid.size && row?.[x]) {
        x++;
      }
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  }
  return parts.join("");
}

export function qrFailureMessage(output: string): string {
  const text = output.toLowerCase();
  if (/timed out waiting for qr code scan|qr code.*expired|qr.*timed out/.test(text)) {
    return "That QR code expired. Press Show a new code and scan it again.";
  }
  if (/failed to encode qr|encode qr payload/.test(text)) {
    return "Android tools could not make a QR code. Press Show a new code, or use a pairing code instead.";
  }
  if (/unable to start pairing client/.test(text)) {
    return "Android's pairing service did not start. Keep Wireless debugging open on the phone, then press Show a new code.";
  }
  if (/usage: adb pair|unknown option|invalid option|unsupported option/.test(text)) {
    return "QR pairing needs Android SDK Platform-Tools 37.0.3 or newer. Update the tools or use a pairing code.";
  }
  if (
    /enoent|not recognized|not found|no such file|nil is not/.test(text) ||
    /could not find 'adb'/.test(text)
  ) {
    return "Android tools were not found. Install Android SDK Platform-Tools and try again.";
  }
  if (/timed out|timeout|timed out waiting for data/.test(text)) {
    return "The phone did not answer. Keep both devices on the same Wi-Fi and try a new code.";
  }
  if (/permission denied|operation not permitted|access is denied/.test(text)) {
    return "This computer could not start Android's pairing service. Try a pairing code instead.";
  }
  return "QR pairing did not finish. Press Show a new code, or use a pairing code instead.";
}

export class AndroidWireless {
  private qrSupport?: { adbPath: string; supported: boolean };

  constructor(
    private readonly runner: CommandRunner,
    private readonly settings: () => ProviderSettings,
  ) {}

  private get adbPath(): string {
    return this.settings().adbPath || "adb";
  }

  private get timeoutMs(): number {
    return this.settings().commandTimeoutMs;
  }

  async supportsQrPairing(): Promise<boolean> {
    const adbPath = this.adbPath;
    if (this.qrSupport?.adbPath === adbPath) {
      return this.qrSupport.supported;
    }
    let supported = false;
    try {
      const res = await this.runner.run(adbPath, ["version"], { timeoutMs: this.timeoutMs });
      const text = `${res.stdout}\n${res.stderr}`;
      supported = res.exitCode === 0 && supportsQrPairing(text);
    } catch {
      supported = false;
    }
    this.qrSupport = { adbPath, supported };
    return supported;
  }

  /**
   * Start `adb pair --qr`, report the QR as soon as all of its lines have arrived,
   * and resolve when the command exits. Stop it to cancel.
   */
  startQrPairing(onQr: (code: QrPairingCode) => void): QrPairingSession {
    let command: RunningCommand | undefined;
    let output = "";
    let sentCode = false;
    let stopped = false;

    const makeResult = (ok: boolean, stoppedByUs: boolean): QrPairingResult => {
      if (ok) {
        return { ok: true, output };
      }
      if (stopped || stoppedByUs) {
        return { ok: false, reason: "cancelled", message: "Cancelled.", output };
      }
      return { ok: false, reason: "failed", message: qrFailureMessage(output), output };
    };

    let done: Promise<QrPairingResult>;
    try {
      command = this.runner.start(this.adbPath, ["pair", "--qr"], {
        onOutput: (text) => {
          output += text;
          if (sentCode) {
            return;
          }
          const grid = parseTerminalQr(output);
          if (!grid) {
            return;
          }
          sentCode = true;
          onQr({ size: grid.size, path: qrGridToPath(grid) });
        },
      });
      const current = command;
      done = current.done.then(
        (res) => {
          if (!output) {
            output = [res.stdout, res.stderr].filter(Boolean).join("\n");
          }
          const ok = res.exitCode === 0 || /successfully paired/i.test(output);
          return makeResult(ok, res.stopped);
        },
        (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          output += `\n${message}`;
          return makeResult(false, false);
        },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      output = message;
      done = Promise.resolve(makeResult(false, false));
    }

    return {
      stop() {
        stopped = true;
        command?.stop();
      },
      done,
    };
  }

  async scan(): Promise<WirelessScan> {
    try {
      const res = await this.runner.run(this.adbPath, ["mdns", "services"], {
        timeoutMs: this.timeoutMs,
      });
      if (res.exitCode !== 0) {
        return { pairing: [], connect: [] };
      }
      return splitWirelessEndpoints(parseMdnsServices(res.stdout));
    } catch {
      return { pairing: [], connect: [] };
    }
  }

  async pair(code: string, endpoint?: string): Promise<PairResult> {
    let target = endpoint?.trim();
    if (target) {
      if (!isValidWirelessAddress(target)) {
        return { ok: false, reason: "bad-address", output: target, endpoint: target };
      }
    } else {
      const scan = await this.scan();
      target = scan.pairing[0]?.address;
      if (!target) {
        return { ok: false, reason: "no-service", output: "" };
      }
    }

    let output = await this.runPair(target, code);
    if (!/successfully paired/i.test(output) && /unable to start pairing client/i.test(output)) {
      await this.restartServer();
      output = await this.runPair(target, code);
    }
    if (/successfully paired/i.test(output)) {
      return { ok: true, endpoint: target, output };
    }
    return { ok: false, reason: "failed", endpoint: target, output };
  }

  private async runPair(endpoint: string, code: string): Promise<string> {
    try {
      const res = await this.runner.run(this.adbPath, ["pair", endpoint, code], {
        timeoutMs: Math.max(this.timeoutMs, 15_000),
      });
      return [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join("\n");
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  async connect(endpoint: string, timeoutMs?: number): Promise<boolean> {
    if (!isValidWirelessAddress(endpoint)) {
      return false;
    }
    try {
      const res = await this.runner.run(this.adbPath, ["connect", endpoint], {
        timeoutMs: timeoutMs ?? Math.max(this.timeoutMs, 15_000),
      });
      const text = `${res.stdout}\n${res.stderr}`;
      return res.exitCode === 0 && /connected to|already connected/i.test(text);
    } catch {
      return false;
    }
  }

  async restartServer(): Promise<void> {
    try {
      await this.runner.run(this.adbPath, ["kill-server"], { timeoutMs: this.timeoutMs });
    } catch {
      // Start still runs even when no server was up.
    }
    try {
      await this.runner.run(this.adbPath, ["start-server"], { timeoutMs: this.timeoutMs });
    } catch {
      // The next command reports the real error.
    }
  }
}
