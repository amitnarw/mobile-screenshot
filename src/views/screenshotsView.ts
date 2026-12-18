import type * as vscode from "vscode";
import type { DeviceInfo } from "../devices/types";
import {
  type DeviceNotice,
  type HostToWebviewMessage,
  isWebviewMessage,
  type WebviewScreenshot,
  type WebviewToHostMessage,
} from "./messages";
import { buildWebviewHtml } from "./webviewHtml";

export interface WebviewHostDeps {
  extensionUri: vscode.Uri;
  getScreenshots: (webview: vscode.Webview) => Promise<WebviewScreenshot[]>;
  getDevices: () => DeviceInfo[];
  getNotices: () => DeviceNotice[];
  getDevicesReady: () => boolean;
  getGalleryReady: () => boolean;
  getCapturingDeviceId: () => string | undefined;
  getSelectedFileName: () => string | undefined;
  getSelectedDeviceId: () => string | undefined;
  localResourceRoots: () => vscode.Uri[];
  onMessage: (message: WebviewToHostMessage) => Promise<void> | void;
  onViewDisposed?: () => void;
}

// Host for the single sidebar screen.
export class ScreenshotsViewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private ready = false;

  constructor(private readonly deps: WebviewHostDeps) {}

  async resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    this.view = webviewView;
    this.ready = false;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: this.deps.localResourceRoots(),
    };
    webviewView.webview.html = await buildWebviewHtml(webviewView.webview, this.deps.extensionUri);
    webviewView.webview.onDidReceiveMessage((message) =>
      this.handleMessage(webviewView.webview, message),
    );
    webviewView.onDidDispose(() => {
      this.ready = false;
      if (this.view === webviewView) {
        this.view = undefined;
      }
      this.deps.onViewDisposed?.();
    });
  }

  async post(message: HostToWebviewMessage): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    await this.view.webview.postMessage(message);
  }

  async refreshScreenshots(): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = {
      type: "screenshots",
      screenshots: await this.deps.getScreenshots(this.view.webview),
      galleryReady: this.deps.getGalleryReady(),
    };
    await this.view.webview.postMessage(msg);
  }

  async refreshDevices(): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = {
      type: "devices",
      devices: this.deps.getDevices(),
      notices: this.deps.getNotices(),
      devicesReady: this.deps.getDevicesReady(),
      ...(this.deps.getSelectedDeviceId()
        ? { selectedDeviceId: this.deps.getSelectedDeviceId() }
        : {}),
    };
    await this.view.webview.postMessage(msg);
  }

  async refreshCapturing(): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = {
      type: "capturing",
      deviceId: this.deps.getCapturingDeviceId(),
    };
    await this.view.webview.postMessage(msg);
  }

  async refreshSelected(fileName: string): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = { type: "selected", fileName };
    await this.view.webview.postMessage(msg);
  }

  async showError(message: string): Promise<void> {
    if (!this.view || !this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = { type: "error", message };
    await this.view.webview.postMessage(msg);
  }

  private async handleMessage(webview: vscode.Webview, message: unknown): Promise<void> {
    if (!isWebviewMessage(message)) {
      return;
    }
    if (message.type === "ready") {
      this.ready = true;
      const msg: HostToWebviewMessage = {
        type: "init",
        screenshots: await this.deps.getScreenshots(webview),
        devices: this.deps.getDevices(),
        notices: this.deps.getNotices(),
        devicesReady: this.deps.getDevicesReady(),
        galleryReady: this.deps.getGalleryReady(),
        ...(this.deps.getSelectedFileName()
          ? { selectedFileName: this.deps.getSelectedFileName() }
          : {}),
        ...(this.deps.getSelectedDeviceId()
          ? { selectedDeviceId: this.deps.getSelectedDeviceId() }
          : {}),
        ...(this.deps.getCapturingDeviceId()
          ? { capturingDeviceId: this.deps.getCapturingDeviceId() }
          : {}),
      };
      await webview.postMessage(msg);
      return;
    }
    await this.deps.onMessage(message);
  }
}
