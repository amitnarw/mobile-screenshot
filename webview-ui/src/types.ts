export type DevicePlatform = "android" | "ios-simulator" | "ios-device";
export type DeviceState =
  | "device"
  | "unauthorized"
  | "offline"
  | "locked"
  | "unavailable"
  | "unknown";

export type DeviceTransport = "usb" | "wifi" | "emulator" | "simulator" | "physical";

export interface DeviceInfo {
  id: string;
  name: string;
  platform: DevicePlatform;
  state: DeviceState;
  model?: string;
  detail?: string;
  transport?: DeviceTransport;
}

export interface WirelessEndpoint {
  name: string;
  address: string;
}

export interface WebviewScreenshot {
  fileName: string;
  filePath: string;
  webviewUri: string;
  platform: DevicePlatform | "unknown";
  deviceId: string;
  deviceName: string;
  capturedAt: string;
  width?: number;
  height?: number;
  sizeBytes: number;
}

export interface DeviceNotice {
  label: string;
  detail?: string;
  showAdbInstallButton?: boolean;
}

export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "capture"; deviceId: string }
  | { type: "refreshDevices" }
  | { type: "openInOsViewer"; fileName: string }
  | { type: "reveal"; fileName: string }
  | { type: "copyPath"; fileName: string }
  | { type: "copyImages"; fileNames: string[] }
  | { type: "delete"; fileName: string }
  | { type: "deleteScreenshots"; fileNames: string[] }
  | { type: "openOutputFolder" }
  | { type: "openAdbInstallPage" }
  | { type: "openWebsite" }
  | { type: "openGuide" }
  | { type: "scanWireless" }
  | { type: "pairWireless"; code: string; endpoint?: string }
  | { type: "startQrPairing" }
  | { type: "stopQrPairing" }
  | { type: "openAndroidHelp" }
  | { type: "selectDevice"; deviceId: string }
  | { type: "selectScreenshot"; fileName: string };

export type HostToWebviewMessage =
  | {
      type: "init";
      screenshots: WebviewScreenshot[];
      devices: DeviceInfo[];
      notices: DeviceNotice[];
      devicesReady: boolean;
      galleryReady: boolean;
      selectedFileName?: string;
      selectedDeviceId?: string;
      capturingDeviceId?: string;
    }
  | { type: "screenshots"; screenshots: WebviewScreenshot[]; galleryReady: boolean }
  | {
      type: "devices";
      devices: DeviceInfo[];
      notices: DeviceNotice[];
      devicesReady: boolean;
      selectedDeviceId?: string;
    }
  | { type: "selected"; fileName: string }
  | { type: "capturing"; deviceId?: string }
  | { type: "wireless"; pairing: WirelessEndpoint[]; connect: WirelessEndpoint[] }
  | {
      type: "pairingStatus";
      status: "pairing" | "connecting" | "done" | "error";
      message?: string;
    }
  | {
      type: "qrPairing";
      status: "starting" | "waiting" | "connecting" | "unsupported" | "error";
      qr?: { size: number; path: string };
      message?: string;
    }
  | { type: "error"; message: string };
