import { sanitizeFileComponent } from "../devices/parsers";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPngBuffer(buf: Buffer): boolean {
  if (buf.length < PNG_SIGNATURE.length) {
    return false;
  }
  return buf.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

export function parsePngDimensions(buf: Buffer): { width: number; height: number } | undefined {
  // PNG: 8-byte signature, then IHDR chunk (length, "IHDR", width, height).
  if (buf.length < 24 || !isPngBuffer(buf)) {
    return undefined;
  }
  if (buf.toString("ascii", 12, 16) !== "IHDR") {
    return undefined;
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export interface FileNameTokens {
  platform: string;
  device: string;
  date: Date;
}

export function buildScreenshotFileName(pattern: string, tokens: FileNameTokens): string {
  const d = tokens.date;
  const pad = (n: number) => String(n).padStart(2, "0");
  const values: Record<string, string> = {
    "{platform}": sanitizeFileComponent(tokens.platform, "device"),
    "{device}": sanitizeFileComponent(tokens.device, "device"),
    "{date}": `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    "{time}": `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
    "{timestamp}": `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(
      d.getHours(),
    )}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
  };
  let name = Object.keys(values).reduce(
    (acc, token) => acc.replaceAll(token, values[token]),
    pattern,
  );
  if (!/\.png$/i.test(name)) {
    name = `${name}.png`;
  }
  // Strip any path separators a custom pattern might contain.
  name = name.replace(/[\\/:*?"<>|]/g, "-");
  return `${sanitizeFileComponent(name.replace(/\.png$/i, ""), "screenshot")}.png`;
}

/** Resolve a collision-free path: `name.png` → `name-2.png`, `name-3.png`, … */
export function uniqueSiblingPath(
  baseName: string,
  exists: (candidate: string) => boolean,
): string {
  if (!exists(baseName)) {
    return baseName;
  }
  const stem = /\.png$/i.test(baseName) ? baseName.slice(0, -4) : baseName;
  for (let i = 2; i < 10000; i++) {
    const candidate = `${stem}-${i}.png`;
    if (!exists(candidate)) {
      return candidate;
    }
  }
  return baseName;
}
