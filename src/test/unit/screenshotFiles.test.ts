import { describe, expect, it } from "vitest";
import {
  buildScreenshotFileName,
  isPngBuffer,
  parsePngDimensions,
  uniqueSiblingPath,
} from "../../services/screenshotFiles";

function makePng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe("PNG helpers", () => {
  it("detects PNG signatures", () => {
    expect(isPngBuffer(makePng(10, 20))).toBe(true);
    expect(isPngBuffer(Buffer.from("not a png at all"))).toBe(false);
    expect(isPngBuffer(Buffer.alloc(2))).toBe(false);
  });

  it("parses IHDR dimensions", () => {
    expect(parsePngDimensions(makePng(1170, 2532))).toEqual({
      width: 1170,
      height: 2532,
    });
    expect(parsePngDimensions(Buffer.from("junk junk junk junk junk"))).toBeUndefined();
  });
});

describe("buildScreenshotFileName", () => {
  const date = new Date(2026, 11, 10, 9, 41, 7);

  it("expands tokens and sanitizes the device name", () => {
    expect(
      buildScreenshotFileName("{platform}-{device}-{timestamp}.png", {
        platform: "android",
        device: "Pixel 8",
        date,
      }),
    ).toBe("android-Pixel-8-20261210-094107.png");
  });

  it("appends .png when missing", () => {
    expect(
      buildScreenshotFileName("{platform}-{device}-{date}", {
        platform: "ios-simulator",
        device: "iPhone 17",
        date,
      }),
    ).toBe("ios-simulator-iPhone-17-20261210.png");
  });
});

describe("uniqueSiblingPath", () => {
  it("suffixes collisions", () => {
    const existing = new Set(["a.png", "a-2.png"]);
    expect(uniqueSiblingPath("a.png", (c) => existing.has(c))).toBe("a-3.png");
    expect(uniqueSiblingPath("b.png", (c) => existing.has(c))).toBe("b.png");
  });
});
