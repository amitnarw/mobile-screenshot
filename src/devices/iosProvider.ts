import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { assertValidPng, errorMessage } from "./androidProvider";
import { CommandError, type CommandRunner } from "./commandRunner";
import { isValidIosDeviceId, parseDevicectlDevices, parseSimctlBooted } from "./parsers";
import type { DeviceInfo, DeviceProvider, ProviderAvailability, ProviderSettings } from "./types";

/**
 * iOS simulator (simctl) and physical device (devicectl, Xcode 26.6+)
 * capture. Both tools require macOS with Xcode installed; on other
 * platforms this provider reports itself unavailable instead of failing.
 */
export class IosProvider implements DeviceProvider {
  readonly platformLabel = "iOS";

  constructor(
    private readonly runner: CommandRunner,
    private readonly settings: () => ProviderSettings,
  ) {}

  private get timeoutMs(): number {
    return this.settings().commandTimeoutMs;
  }

  async isAvailable(): Promise<ProviderAvailability> {
    if (process.platform !== "darwin") {
      return {
        available: false,
        reason: `iOS capture requires macOS with Xcode (this host is ${process.platform}). Android devices still work here.`,
      };
    }
    try {
      const res = await this.runner.run("xcrun", ["--find", "simctl"], {
        timeoutMs: this.timeoutMs,
      });
      if (res.exitCode !== 0) {
        return {
          available: false,
          reason: "Xcode command line tools not found. Install Xcode, then retry on macOS.",
        };
      }
      return { available: true };
    } catch (err) {
      return { available: false, reason: errorMessage(err) };
    }
  }

  async listDevices(): Promise<DeviceInfo[]> {
    const devices: DeviceInfo[] = [];

    const simRes = await this.runner.run("xcrun", ["simctl", "list", "-j", "devices", "booted"], {
      timeoutMs: this.timeoutMs,
    });
    if (simRes.exitCode === 0) {
      devices.push(...parseSimctlBooted(simRes.stdout));
    }

    if (this.settings().useDevicectlForIosDevices) {
      try {
        devices.push(...(await this.listPhysicalDevices()));
      } catch {
        // devicectl is unavailable on older Xcode; simulators still list.
      }
    }
    return devices;
  }

  private async listPhysicalDevices(): Promise<DeviceInfo[]> {
    const jsonPath = await tempJsonPath("devicectl-list");
    try {
      const res = await this.runner.run(
        "xcrun",
        ["devicectl", "list", "devices", "--json-output", jsonPath],
        { timeoutMs: this.timeoutMs },
      );
      if (res.exitCode !== 0) {
        return [];
      }
      let text = res.stdout;
      try {
        text = await fs.readFile(jsonPath, "utf8");
      } catch {
        // Fall back to stdout when no JSON file was produced.
      }
      return parseDevicectlDevices(text);
    } finally {
      await fs.rm(jsonPath, { force: true }).catch(() => undefined);
    }
  }

  async capture(device: DeviceInfo, destinationPath: string): Promise<void> {
    if (!isValidIosDeviceId(device.id)) {
      throw new CommandError(`Refusing to capture: invalid iOS device id '${device.id}'.`);
    }
    if (device.platform === "ios-device") {
      await this.capturePhysical(device, destinationPath);
    } else {
      await this.captureSimulator(device, destinationPath);
    }
    await assertValidPng(destinationPath, device);
  }

  private async captureSimulator(device: DeviceInfo, destinationPath: string): Promise<void> {
    const res = await this.runner.run(
      "xcrun",
      ["simctl", "io", device.id, "screenshot", "--type=png", destinationPath],
      { timeoutMs: this.timeoutMs },
    );
    if (res.exitCode !== 0) {
      throw new CommandError(
        `simctl screenshot failed for ${device.name}: ${res.stderr.trim() || res.stdout.trim()}`,
        { exitCode: res.exitCode, stderr: res.stderr },
      );
    }
  }

  private async capturePhysical(device: DeviceInfo, destinationPath: string): Promise<void> {
    const jsonPath = await tempJsonPath("devicectl-capture");
    try {
      const res = await this.runner.run(
        "xcrun",
        [
          "devicectl",
          "device",
          "capture",
          "screenshot",
          "--device",
          device.id,
          "--destination",
          destinationPath,
          "--json-output",
          jsonPath,
        ],
        { timeoutMs: this.timeoutMs },
      );
      if (res.exitCode !== 0) {
        throw new CommandError(
          `devicectl screenshot failed for ${device.name} (device must be unlocked; Xcode 26.6+ is required): ${res.stderr.trim() || res.stdout.trim()}`,
          { exitCode: res.exitCode, stderr: res.stderr },
        );
      }
    } finally {
      await fs.rm(jsonPath, { force: true }).catch(() => undefined);
    }
  }
}

async function tempJsonPath(prefix: string): Promise<string> {
  const unique = `${prefix}-${process.pid}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.json`;
  return path.join(os.tmpdir(), unique);
}
