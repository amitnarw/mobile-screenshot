import * as fs from "node:fs";
import * as path from "node:path";
import { CommandError } from "../devices/commandRunner";
import type { DeviceInfo, DeviceProvider, ScreenshotMeta } from "../devices/types";
import { buildScreenshotFileName, parsePngDimensions, uniqueSiblingPath } from "./screenshotFiles";

export interface CaptureServiceDeps {
  androidProvider: DeviceProvider;
  iosProvider: DeviceProvider;
  resolveOutputDir: () => Promise<string>;
  filenamePattern: () => string;
}

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg"]);

export class CaptureService {
  private gallery: ScreenshotMeta[] = [];

  constructor(private readonly deps: CaptureServiceDeps) {}

  listScreenshots(): ScreenshotMeta[] {
    return [...this.gallery];
  }

  findByFileName(fileName: string): ScreenshotMeta | undefined {
    return this.gallery.find((s) => s.fileName === fileName);
  }

  setGallery(entries: ScreenshotMeta[]): void {
    this.gallery = [...entries].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  addToGallery(meta: ScreenshotMeta): void {
    this.gallery = [meta, ...this.gallery.filter((s) => s.fileName !== meta.fileName)].sort(
      (a, b) => b.capturedAt.localeCompare(a.capturedAt),
    );
  }

  removeFromGallery(fileName: string): void {
    this.gallery = this.gallery.filter((s) => s.fileName !== fileName);
  }

  private providerFor(device: DeviceInfo): DeviceProvider {
    return device.platform === "android" ? this.deps.androidProvider : this.deps.iosProvider;
  }

  async capture(device: DeviceInfo): Promise<ScreenshotMeta> {
    if (device.state !== "device") {
      throw new CommandError(
        device.state === "unauthorized"
          ? `${device.name} is unauthorized. Unlock the device and accept the USB debugging prompt, then refresh.`
          : device.state === "offline"
            ? `${device.name} is offline. Reconnect it and refresh devices.`
            : `Cannot capture from ${device.name}: device state is '${device.state}'.`,
      );
    }

    const outputDir = await this.deps.resolveOutputDir();
    await fs.promises.mkdir(outputDir, { recursive: true });

    const now = new Date();
    const wanted = buildScreenshotFileName(this.deps.filenamePattern(), {
      platform: device.platform,
      device: device.name,
      date: now,
    });
    const fileName = uniqueSiblingPath(wanted, (candidate) =>
      fs.existsSync(path.join(outputDir, candidate)),
    );
    const destinationPath = path.join(outputDir, fileName);

    const provider = this.providerFor(device);
    await provider.capture(device, destinationPath);

    const stat = await fs.promises.stat(destinationPath);
    const dimensions = await readPngDimensions(destinationPath);
    const meta: ScreenshotMeta = {
      fileName,
      filePath: destinationPath,
      platform: device.platform,
      deviceId: device.id,
      deviceName: device.name,
      capturedAt: now.toISOString(),
      sizeBytes: stat.size,
      ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
    };
    this.addToGallery(meta);
    return meta;
  }

  /** Rebuild the gallery from files currently in the output folder. */
  async scanOutputDir(outputDir: string): Promise<ScreenshotMeta[]> {
    let names: string[];
    try {
      names = await fs.promises.readdir(outputDir);
    } catch {
      this.setGallery([]);
      return [];
    }
    const known = new Map(this.gallery.map((s) => [s.fileName, s]));
    const entries: ScreenshotMeta[] = [];
    for (const fileName of names) {
      if (!IMAGE_EXTENSIONS.has(path.extname(fileName).toLowerCase())) {
        continue;
      }
      const filePath = path.join(outputDir, fileName);
      try {
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile()) {
          continue;
        }
        const prior = known.get(fileName);
        const dimensions = fileName.toLowerCase().endsWith(".png")
          ? await readPngDimensions(filePath)
          : undefined;
        entries.push({
          fileName,
          filePath,
          platform: prior?.platform ?? "unknown",
          deviceId: prior?.deviceId ?? "",
          deviceName: prior?.deviceName ?? fileName,
          capturedAt: prior?.capturedAt ?? stat.mtime.toISOString(),
          sizeBytes: stat.size,
          ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
        });
      } catch {
        // Skip unreadable entries (e.g. deleted mid-scan).
      }
    }
    this.setGallery(entries);
    return this.listScreenshots();
  }

  async deleteScreenshot(meta: ScreenshotMeta): Promise<void> {
    await fs.promises.rm(meta.filePath, { force: true });
    this.removeFromGallery(meta.fileName);
  }
}

async function readPngDimensions(
  filePath: string,
): Promise<{ width: number; height: number } | undefined> {
  try {
    const fh = await fs.promises.open(filePath, "r");
    try {
      const buf = Buffer.alloc(24);
      await fh.read(buf, 0, 24, 0);
      return parsePngDimensions(buf);
    } finally {
      await fh.close();
    }
  } catch {
    return undefined;
  }
}
