import type { DeviceInfo, ScreenshotMeta } from "../devices/types";

/** A short note shown under the device area, like the iPhone on Windows note. */
export interface DeviceNotice {
  label: string;
  detail?: string;
  /** True when the note should show a button that opens the adb install page. */
  showAdbInstallButton?: boolean;
}

/** A phone endpoint found by adb mDNS for the pairing panel. */
export interface WebviewWirelessEndpoint {
  name: string;
  address: string;
}

/** Screenshot shape sent to webviews. The image src is a data URI or a webview URI. */
export interface WebviewScreenshot extends ScreenshotMeta {
  webviewUri: string;
}

/** Messages from the React webview back to the extension host. */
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

/** Messages from the extension host to the React webview. */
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
  | {
      type: "wireless";
      pairing: WebviewWirelessEndpoint[];
      connect: WebviewWirelessEndpoint[];
    }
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

export function isWebviewMessage(value: unknown): value is WebviewToHostMessage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const type = (value as { type?: unknown }).type;
  return typeof type === "string";
}
