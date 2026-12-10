import type { DeviceInfo, DeviceState, DeviceTransport } from "./types";

/** Parse `adb devices -l` output into device entries. */
export function parseAdbDevices(output: string): DeviceInfo[] {
  const devices: DeviceInfo[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === "List of devices attached") {
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length < 2) {
      continue;
    }
    const [serial, stateToken, ...rest] = parts;
    const state = mapAdbState(stateToken);
    const props = new Map<string, string>();
    for (const token of rest) {
      const idx = token.indexOf(":");
      if (idx > 0) {
        props.set(token.slice(0, idx), token.slice(idx + 1));
      }
    }
    const model = props.get("model")?.replace(/_/g, " ");
    devices.push({
      id: serial,
      name: model ?? serial,
      platform: "android",
      state,
      transport: androidTransport(serial),
      ...(model ? { model } : {}),
      detail: line,
    });
  }
  return devices;
}

/** Short label for how a device is connected, like USB or Wi-Fi. */
export function transportLabel(device: DeviceInfo): string {
  switch (device.transport) {
    case "usb":
      return "USB";
    case "wifi":
      return "Wi-Fi";
    case "emulator":
      return "Emulator";
    case "simulator":
      return "Simulator";
    case "physical":
      return "USB";
    default:
      return device.platform === "android" ? "Android" : "iOS";
  }
}

/** Short friendly name for a device. Emulators read as Emulator (model). */
export function deviceDisplayName(device: DeviceInfo): string {
  if (device.transport === "emulator") {
    const detail = device.model ?? device.name;
    return detail && detail !== "Emulator" ? `Emulator (${detail})` : "Emulator";
  }
  return device.name;
}

/** Classify an adb serial by how the device is connected. */
export function androidTransport(serial: string): DeviceTransport {
  if (serial.startsWith("emulator-")) {
    return "emulator";
  }
  if (serial.includes("_adb-tls-connect") || /:\d+$/.test(serial)) {
    return "wifi";
  }
  return "usb";
}

const TRANSPORT_RANK: Record<DeviceTransport, number> = {
  usb: 0,
  wifi: 1,
  emulator: 2,
  simulator: 3,
  physical: 4,
};

/**
 * Collapse entries that are the same physical device reached via two
 * transports (e.g. an IP `192.168.1.5:5555` entry and its mDNS
 * `adb-<serial>._adb-tls-connect._tcp` entry), preferring USB, then Wi-Fi.
 */
export function dedupeDevicesByPhysicalSerial(devices: DeviceInfo[]): DeviceInfo[] {
  const byKey = new Map<string, DeviceInfo>();
  for (const device of devices) {
    const key = device.physicalSerial ?? device.id;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, device);
      continue;
    }
    const rank = (d: DeviceInfo) => TRANSPORT_RANK[d.transport ?? "usb"] ?? 99;
    if (rank(device) < rank(existing)) {
      byKey.set(key, device);
    }
  }
  return [...byKey.values()];
}

function mapAdbState(token: string): DeviceState {
  switch (token) {
    case "device":
      return "device";
    case "unauthorized":
      return "unauthorized";
    case "offline":
      return "offline";
    default:
      return "unknown";
  }
}

/** Parse `xcrun simctl list -j devices booted` output. */
export function parseSimctlBooted(output: string): DeviceInfo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return [];
  }
  const devices: DeviceInfo[] = [];
  const groups = (parsed as { devices?: Record<string, unknown[]> })?.devices;
  if (!groups || typeof groups !== "object") {
    return devices;
  }
  for (const [runtime, entries] of Object.entries(groups)) {
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const e = entry as Record<string, unknown>;
      const udid = typeof e.udid === "string" ? e.udid : undefined;
      const name = typeof e.name === "string" ? e.name : undefined;
      const state = typeof e.state === "string" ? e.state : undefined;
      if (!udid || state !== "Booted") {
        continue;
      }
      devices.push({
        id: udid,
        name: name ?? udid,
        platform: "ios-simulator",
        state: "device",
        transport: "simulator",
        detail: runtime,
      });
    }
  }
  return devices;
}

/**
 * Parse `xcrun devicectl list devices --json-output <file>` output.
 * The devicectl JSON shape is not a documented stable contract, so this
 * walks the object graph defensively looking for device-like entries.
 */
export function parseDevicectlDevices(jsonText: string): DeviceInfo[] {
  let parsed: unknown;
  try {
    parsed = jsonText.trim().length > 0 ? JSON.parse(jsonText) : undefined;
  } catch {
    return [];
  }
  if (!parsed) {
    return [];
  }
  const found: DeviceInfo[] = [];
  const seen = new Set<string>();

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    if (!node || typeof node !== "object") {
      return;
    }
    const obj = node as Record<string, unknown>;
    const identifier =
      typeof obj.identifier === "string"
        ? obj.identifier
        : typeof obj.udid === "string"
          ? obj.udid
          : undefined;
    const deviceProps = isRecord(obj.deviceProperties) ? obj.deviceProperties : undefined;
    const hardwareProps = isRecord(obj.hardwareProperties) ? obj.hardwareProperties : undefined;
    const name =
      (typeof deviceProps?.name === "string" ? deviceProps.name : undefined) ??
      (typeof obj.name === "string" ? obj.name : undefined);
    if (identifier && name && !seen.has(identifier)) {
      seen.add(identifier);
      const osVersion =
        typeof deviceProps?.osVersionNumber === "string" ? deviceProps.osVersionNumber : undefined;
      const productType =
        typeof hardwareProps?.productType === "string"
          ? hardwareProps.productType
          : typeof hardwareProps?.marketingName === "string"
            ? hardwareProps.marketingName
            : undefined;
      found.push({
        id: identifier,
        name,
        platform: "ios-device",
        state: "device",
        transport: "physical",
        ...(productType ? { model: productType } : {}),
        ...(osVersion ? { detail: `iOS ${osVersion}` } : {}),
      });
    }
    for (const value of Object.values(obj)) {
      visit(value);
    }
  };

  visit(parsed);
  return found;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keep a string safe to use as one path component of a screenshot file name. */
export function sanitizeFileComponent(input: string, fallback = "device"): string {
  const cleaned = input
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** adb serials: `emulator-5554`, USB serials, or `192.168.1.5:5555`. */
export function isValidAdbSerial(serial: string): boolean {
  return /^[A-Za-z0-9._:-]+$/.test(serial) && serial.length <= 128;
}

/** iOS UDIDs / CoreDevice identifiers. */
export function isValidIosDeviceId(id: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(id) && id.length <= 128;
}
