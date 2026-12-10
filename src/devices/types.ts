export type DevicePlatform = "android" | "ios-simulator" | "ios-device";

export type DeviceState =
  | "device"
  | "unauthorized"
  | "offline"
  | "locked"
  | "unavailable"
  | "unknown";

export interface DeviceInfo {
  /** adb serial (Android) or UDID/identifier (iOS). */
  id: string;
  name: string;
  platform: DevicePlatform;
  state: DeviceState;
  model?: string;
  detail?: string;
}

export interface ProviderAvailability {
  available: boolean;
  reason?: string;
}

export interface DeviceProvider {
  readonly platformLabel: string;
  isAvailable(): Promise<ProviderAvailability>;
  listDevices(): Promise<DeviceInfo[]>;
  capture(device: DeviceInfo, destinationPath: string): Promise<void>;
}

export interface ScreenshotMeta {
  fileName: string;
  filePath: string;
  platform: DevicePlatform | "unknown";
  deviceId: string;
  deviceName: string;
  capturedAt: string;
  width?: number;
  height?: number;
  sizeBytes: number;
}

export interface ProviderSettings {
  adbPath: string;
  commandTimeoutMs: number;
  useDevicectlForIosDevices: boolean;
}
