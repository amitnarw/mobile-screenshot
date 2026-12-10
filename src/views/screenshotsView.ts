import * as vscode from "vscode";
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
}

abstract class BaseGalleryWebview {
  protected ready = false;

  constructor(protected readonly deps: WebviewHostDeps) {}

  async updateScreenshots(webview: vscode.Webview): Promise<void> {
    if (!this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = {
      type: "screenshots",
      screenshots: await this.deps.getScreenshots(webview),
      galleryReady: this.deps.getGalleryReady(),
    };
    await webview.postMessage(msg);
  }

  async updateDevices(webview: vscode.Webview): Promise<void> {
    if (!this.ready) {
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
    await webview.postMessage(msg);
  }

  async updateCapturing(webview: vscode.Webview): Promise<void> {
    if (!this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = {
      type: "capturing",
      deviceId: this.deps.getCapturingDeviceId(),
    };
    await webview.postMessage(msg);
  }

  async updateSelected(webview: vscode.Webview, fileName: string): Promise<void> {
    if (!this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = { type: "selected", fileName };
    await webview.postMessage(msg);
  }

  async postError(webview: vscode.Webview, message: string): Promise<void> {
    if (!this.ready) {
      return;
    }
    const msg: HostToWebviewMessage = { type: "error", message };
    await webview.postMessage(msg);
  }

  protected async handleMessage(
    webview: vscode.Webview,
    message: unknown,
    mode: "sidebar" | "panel",
  ): Promise<void> {
    if (!isWebviewMessage(message)) {
      return;
    }
    if (message.type === "ready") {
      this.ready = true;
      const msg: HostToWebviewMessage = {
        type: "init",
        mode,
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

  protected async htmlFor(webview: vscode.Webview): Promise<string> {
    return buildWebviewHtml(webview, this.deps.extensionUri);
  }
}

export class ScreenshotsViewProvider
  extends BaseGalleryWebview
  implements vscode.WebviewViewProvider
{
  private view?: vscode.WebviewView;

  constructor(deps: WebviewHostDeps) {
    super(deps);
  }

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
    webviewView.webview.html = await this.htmlFor(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((message) =>
      this.handleMessage(webviewView.webview, message, "sidebar"),
    );
    webviewView.onDidDispose(() => {
      this.ready = false;
      if (this.view === webviewView) {
        this.view = undefined;
      }
    });
  }

  async refreshScreenshots(): Promise<void> {
    if (this.view) {
      await this.updateScreenshots(this.view.webview);
    }
  }

  async refreshDevices(): Promise<void> {
    if (this.view) {
      await this.updateDevices(this.view.webview);
    }
  }

  async refreshCapturing(): Promise<void> {
    if (this.view) {
      await this.updateCapturing(this.view.webview);
    }
  }

  async refreshSelected(fileName: string): Promise<void> {
    if (this.view) {
      await this.updateSelected(this.view.webview, fileName);
    }
  }

  async showError(message: string): Promise<void> {
    if (this.view) {
      await this.postError(this.view.webview, message);
    }
  }
}

export class ScreenshotPanel extends BaseGalleryWebview {
  private panel?: vscode.WebviewPanel;

  constructor(deps: WebviewHostDeps) {
    super(deps);
  }

  async show(): Promise<void> {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "mobileScreenshot.preview",
      "Mobile Screenshot",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: false,
        localResourceRoots: this.deps.localResourceRoots(),
      },
    );
    this.panel = panel;
    this.ready = false;
    panel.iconPath = vscode.Uri.joinPath(this.deps.extensionUri, "media", "icon.svg");
    panel.webview.html = await this.htmlFor(panel.webview);
    panel.webview.onDidReceiveMessage((message) =>
      this.handleMessage(panel.webview, message, "panel"),
    );
    panel.onDidDispose(() => {
      this.ready = false;
      if (this.panel === panel) {
        this.panel = undefined;
      }
    });
  }

  get isVisible(): boolean {
    return this.panel !== undefined;
  }

  async refreshScreenshots(): Promise<void> {
    if (this.panel) {
      await this.updateScreenshots(this.panel.webview);
    }
  }

  async refreshDevices(): Promise<void> {
    if (this.panel) {
      await this.updateDevices(this.panel.webview);
    }
  }

  async refreshCapturing(): Promise<void> {
    if (this.panel) {
      await this.updateCapturing(this.panel.webview);
    }
  }

  async refreshSelected(fileName: string): Promise<void> {
    if (this.panel) {
      await this.updateSelected(this.panel.webview, fileName);
    }
  }

  async showError(message: string): Promise<void> {
    if (this.panel) {
      await this.postError(this.panel.webview, message);
    }
  }
}
