import type { DeviceInfo, ScreenshotMeta } from "../devices/types";

/** Screenshot shape sent to webviews (image src is already a webview URI). */
export interface WebviewScreenshot extends ScreenshotMeta {
  webviewUri: string;
}

/** Messages from the React webview back to the extension host. */
export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "capture"; deviceId: string }
  | { type: "refreshDevices" }
  | { type: "openPanel"; fileName?: string }
  | { type: "openInEditor"; fileName: string }
  | { type: "reveal"; fileName: string }
  | { type: "copyPath"; fileName: string }
  | { type: "delete"; fileName: string }
  | { type: "openOutputFolder" }
  | { type: "selectScreenshot"; fileName: string };

/** Messages from the extension host to the React webview. */
export type HostToWebviewMessage =
  | {
      type: "init";
      mode: "sidebar" | "panel";
      screenshots: WebviewScreenshot[];
      devices: DeviceInfo[];
      selectedFileName?: string;
      selectedDeviceId?: string;
      capturingDeviceId?: string;
    }
  | { type: "screenshots"; screenshots: WebviewScreenshot[] }
  | { type: "devices"; devices: DeviceInfo[]; selectedDeviceId?: string }
  | { type: "selected"; fileName: string }
  | { type: "capturing"; deviceId?: string }
  | { type: "error"; message: string };

export function isWebviewMessage(value: unknown): value is WebviewToHostMessage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const type = (value as { type?: unknown }).type;
  return typeof type === "string";
}
