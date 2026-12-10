import * as fs from "node:fs/promises";
import { isPngBuffer } from "../services/screenshotFiles";
import { CommandError, type CommandRunner } from "./commandRunner";
import { dedupeDevicesByPhysicalSerial, isValidAdbSerial, parseAdbDevices } from "./parsers";
import type { DeviceInfo, DeviceProvider, ProviderAvailability, ProviderSettings } from "./types";

export class AndroidProvider implements DeviceProvider {
  readonly platformLabel = "Android";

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

  async isAvailable(): Promise<ProviderAvailability> {
    try {
      const res = await this.runner.run(this.adbPath, ["version"], {
        timeoutMs: this.timeoutMs,
      });
      if (res.exitCode !== 0) {
        return {
          available: false,
          reason: `adb exited with code ${res.exitCode}: ${res.stderr.trim()}`,
        };
      }
      return { available: true };
    } catch (err) {
      return { available: false, reason: errorMessage(err) };
    }
  }

  async listDevices(): Promise<DeviceInfo[]> {
    const res = await this.runner.run(this.adbPath, ["devices", "-l"], {
      timeoutMs: this.timeoutMs,
    });
    if (res.exitCode !== 0) {
      throw new CommandError(
        `adb devices failed (exit ${res.exitCode}): ${res.stderr.trim() || res.stdout.trim()}`,
        { exitCode: res.exitCode, stderr: res.stderr },
      );
    }
    const devices = parseAdbDevices(res.stdout);
    // Enrich usable devices with their model name and hardware serial.
    // The hardware serial lets us collapse the same phone appearing twice
    // (once by IP, once by mDNS name) into a single list entry.
    for (const device of devices) {
      if (device.state !== "device") {
        continue;
      }
      const model = await this.getProp(device.id, "ro.product.model");
      if (model && !device.model) {
        device.name = model;
        device.model = model;
      }
      const serial = await this.getProp(device.id, "ro.serialno");
      if (serial && serial !== "unknown") {
        device.physicalSerial = serial;
      }
    }
    return dedupeDevicesByPhysicalSerial(devices);
  }

  private async getProp(serial: string, prop: string): Promise<string | undefined> {
    try {
      const res = await this.runner.run(this.adbPath, ["-s", serial, "shell", "getprop", prop], {
        timeoutMs: this.timeoutMs,
      });
      const value = res.stdout.trim();
      return res.exitCode === 0 && value.length > 0 ? value : undefined;
    } catch {
      return undefined;
    }
  }

  async capture(device: DeviceInfo, destinationPath: string): Promise<void> {
    if (!isValidAdbSerial(device.id)) {
      throw new CommandError(`Refusing to capture: invalid adb serial '${device.id}'.`);
    }
    // exec-out streams raw bytes; a shell redirect would corrupt the PNG
    // via line-ending conversion (notably on Windows).
    await this.runner.runToFile(
      this.adbPath,
      ["-s", device.id, "exec-out", "screencap", "-p"],
      destinationPath,
      { timeoutMs: this.timeoutMs },
    );
    await assertValidPng(destinationPath, device);
  }
}

export async function assertValidPng(filePath: string, device: DeviceInfo): Promise<void> {
  let head: Buffer;
  try {
    const fh = await fs.open(filePath, "r");
    try {
      const buf = Buffer.alloc(8);
      await fh.read(buf, 0, 8, 0);
      head = buf;
    } finally {
      await fh.close();
    }
  } catch (err) {
    throw new CommandError(
      `Screenshot capture produced no readable file for ${device.name}: ${errorMessage(err)}`,
    );
  }
  if (!isPngBuffer(head)) {
    await fs.rm(filePath, { force: true }).catch(() => undefined);
    throw new CommandError(
      `Screenshot of ${device.name} was not a valid PNG. The screen may be locked, or the app uses FLAG_SECURE (which blocks screenshots).`,
    );
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
