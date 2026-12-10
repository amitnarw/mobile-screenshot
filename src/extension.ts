import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";
import { AndroidProvider, errorMessage } from "./devices/androidProvider";
import { NodeCommandRunner } from "./devices/commandRunner";
import { IosProvider } from "./devices/iosProvider";
import type { DeviceInfo, ProviderSettings, ScreenshotMeta } from "./devices/types";
import { CaptureService } from "./services/captureService";
import {
  DevicesTreeProvider,
  type DevicesTreeState,
  DeviceTreeItem,
} from "./views/devicesTreeProvider";
import type { WebviewScreenshot, WebviewToHostMessage } from "./views/messages";
import {
  ScreenshotPanel,
  ScreenshotsViewProvider,
  type WebviewHostDeps,
} from "./views/screenshotsView";

const GALLERY_STATE_KEY = "mobileScreenshot.gallery";

function readSettings(): ProviderSettings {
  const cfg = vscode.workspace.getConfiguration("mobileScreenshot");
  return {
    adbPath: cfg.get<string>("adbPath", "adb"),
    commandTimeoutMs: Math.max(5, cfg.get<number>("commandTimeoutSeconds", 20)) * 1000,
    useDevicectlForIosDevices: cfg.get<boolean>("useDevicectlForIosDevices", true),
  };
}

export function activate(context: vscode.ExtensionContext): void {
  const runner = new NodeCommandRunner();
  const settings = (): ProviderSettings => readSettings();

  const androidProvider = new AndroidProvider(runner, settings);
  const iosProvider = new IosProvider(runner, settings);
  const providers = [androidProvider, iosProvider];

  async function resolveOutputDir(): Promise<string> {
    const cfg = vscode.workspace.getConfiguration("mobileScreenshot");
    const configured = cfg.get<string>("outputFolder", "screenshots");
    if (path.isAbsolute(configured)) {
      return configured;
    }
    const workspace = vscode.workspace.workspaceFolders?.[0];
    if (workspace) {
      return path.join(workspace.uri.fsPath, configured);
    }
    return path.join(context.globalStorageUri.fsPath, "screenshots");
  }

  const captureService = new CaptureService({
    androidProvider,
    iosProvider,
    resolveOutputDir,
    filenamePattern: () =>
      vscode.workspace
        .getConfiguration("mobileScreenshot")
        .get<string>("filenamePattern", "{platform}-{device}-{timestamp}.png"),
  });

  const devicesState: DevicesTreeState = { devices: [], notices: [] };
  let capturingDeviceId: string | undefined;
  let selectedFileName: string | undefined;

  // Restore gallery metadata from the previous session, then reconcile
  // with the files actually present in the output folder.
  const persisted = context.globalState.get<ScreenshotMeta[]>(GALLERY_STATE_KEY, []);
  if (persisted.length > 0) {
    captureService.setGallery(persisted);
    selectedFileName = persisted[0]?.fileName;
  }
  function persistGallery(): void {
    void context.globalState.update(GALLERY_STATE_KEY, captureService.listScreenshots());
  }

  const treeProvider = new DevicesTreeProvider(() => devicesState);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("mobileScreenshot.devices", treeProvider),
  );

  function localResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(context.extensionUri, "media"),
      context.globalStorageUri,
    ];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      roots.push(folder.uri);
    }
    return roots;
  }

  function toWebviewScreenshots(webview: vscode.Webview): WebviewScreenshot[] {
    return captureService.listScreenshots().map((meta) => ({
      ...meta,
      webviewUri: webview.asWebviewUri(vscode.Uri.file(meta.filePath)).toString(),
    }));
  }

  // Forward declarations; assigned below once the views exist.
  let sidebarView: ScreenshotsViewProvider;
  let panel: ScreenshotPanel;

  async function broadcastScreenshots(): Promise<void> {
    await sidebarView?.refreshScreenshots();
    await panel?.refreshScreenshots();
  }
  async function broadcastDevices(): Promise<void> {
    await sidebarView?.refreshDevices();
    await panel?.refreshDevices();
  }
  async function broadcastCapturing(): Promise<void> {
    await sidebarView?.refreshCapturing();
    await panel?.refreshCapturing();
  }
  async function broadcastSelected(fileName: string): Promise<void> {
    await sidebarView?.refreshSelected(fileName);
    await panel?.refreshSelected(fileName);
  }
  async function broadcastError(message: string): Promise<void> {
    await sidebarView?.showError(message);
    await panel?.showError(message);
  }

  async function runCapture(device: DeviceInfo): Promise<ScreenshotMeta | undefined> {
    capturingDeviceId = device.id;
    await broadcastCapturing();
    try {
      const meta = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Capturing screenshot from ${device.name}…`,
          cancellable: false,
        },
        () => captureService.capture(device),
      );
      selectedFileName = meta.fileName;
      persistGallery();
      await broadcastScreenshots();
      await broadcastSelected(meta.fileName);
      const action = await vscode.window.showInformationMessage(
        `Saved screenshot ${meta.fileName}`,
        "Open Preview",
      );
      if (action === "Open Preview") {
        await panel.show();
      }
      return meta;
    } catch (err) {
      const message = errorMessage(err);
      await broadcastError(message);
      void vscode.window.showErrorMessage(`Mobile Screenshot: ${message}`);
      return undefined;
    } finally {
      capturingDeviceId = undefined;
      await broadcastCapturing();
    }
  }

  async function refreshDevices(): Promise<void> {
    devicesState.devices = [];
    devicesState.notices = [];
    for (const provider of providers) {
      const availability = await provider.isAvailable();
      if (!availability.available) {
        devicesState.notices.push(
          `${provider.platformLabel}: ${availability.reason ?? "unavailable"}`,
        );
        continue;
      }
      try {
        devicesState.devices.push(...(await provider.listDevices()));
      } catch (err) {
        devicesState.notices.push(`${provider.platformLabel}: ${errorMessage(err)}`);
      }
    }
    treeProvider.refresh();
    await broadcastDevices();
  }

  async function scanGallery(): Promise<void> {
    const dir = await resolveOutputDir();
    await captureService.scanOutputDir(dir);
    if (selectedFileName && !captureService.findByFileName(selectedFileName)) {
      selectedFileName = captureService.listScreenshots()[0]?.fileName;
    }
    persistGallery();
    await broadcastScreenshots();
  }

  async function openOutputFolder(): Promise<void> {
    const dir = await resolveOutputDir();
    await fs.mkdir(dir, { recursive: true });
    await vscode.env.openExternal(vscode.Uri.file(dir));
  }

  async function handleWebviewMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case "capture": {
        const device = devicesState.devices.find((d) => d.id === message.deviceId);
        if (!device) {
          await broadcastError("That device is no longer connected. Refreshing the device list…");
          await refreshDevices();
          return;
        }
        await runCapture(device);
        return;
      }
      case "refreshDevices":
        await refreshDevices();
        return;
      case "openPanel":
        if (message.fileName) {
          selectedFileName = message.fileName;
          await broadcastSelected(message.fileName);
        }
        await panel.show();
        return;
      case "selectScreenshot":
        selectedFileName = message.fileName;
        await broadcastSelected(message.fileName);
        return;
      case "openInEditor": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          await vscode.window.showTextDocument(vscode.Uri.file(meta.filePath), {
            preview: true,
          });
        }
        return;
      }
      case "reveal": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(meta.filePath));
        }
        return;
      }
      case "copyPath": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          await vscode.env.clipboard.writeText(meta.filePath);
          void vscode.window.showInformationMessage(`Copied ${meta.filePath}`);
        }
        return;
      }
      case "delete": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          await captureService.deleteScreenshot(meta);
          if (selectedFileName === meta.fileName) {
            selectedFileName = captureService.listScreenshots()[0]?.fileName;
          }
          persistGallery();
          await broadcastScreenshots();
        }
        return;
      }
      case "openOutputFolder":
        await openOutputFolder();
        return;
      default:
        return;
    }
  }

  const webviewDeps: WebviewHostDeps = {
    extensionUri: context.extensionUri,
    getScreenshots: toWebviewScreenshots,
    getDevices: () => devicesState.devices,
    getCapturingDeviceId: () => capturingDeviceId,
    getSelectedFileName: () => selectedFileName,
    localResourceRoots,
    onMessage: handleWebviewMessage,
  };
  sidebarView = new ScreenshotsViewProvider(webviewDeps);
  panel = new ScreenshotPanel(webviewDeps);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("mobileScreenshot.screenshots", sidebarView, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  function resolveMetaArg(arg: unknown): ScreenshotMeta | undefined {
    if (typeof arg === "string") {
      return captureService.findByFileName(arg);
    }
    if (arg instanceof vscode.Uri) {
      return captureService.findByFileName(path.basename(arg.fsPath));
    }
    if (arg && typeof arg === "object" && "fileName" in arg) {
      return captureService.findByFileName(String(arg.fileName));
    }
    if (selectedFileName) {
      return captureService.findByFileName(selectedFileName);
    }
    return undefined;
  }

  async function captureCommand(arg?: unknown): Promise<void> {
    let device: DeviceInfo | undefined;
    if (arg instanceof DeviceTreeItem) {
      device = arg.device;
    } else if (typeof arg === "string") {
      device = devicesState.devices.find((d) => d.id === arg);
    } else if (arg && typeof arg === "object" && "id" in arg && "platform" in arg) {
      device = arg as DeviceInfo;
    }
    if (!device) {
      const usable = devicesState.devices.filter((d) => d.state === "device");
      if (usable.length === 0) {
        await refreshDevices();
        const refreshed = devicesState.devices.filter((d) => d.state === "device");
        if (refreshed.length === 0) {
          void vscode.window.showWarningMessage(
            "Mobile Screenshot: no capturable device found. Connect a device, unlock it, and refresh.",
          );
          return;
        }
        device = refreshed[0];
        if (refreshed.length > 1) {
          const picked = await pickDevice(refreshed);
          if (!picked) {
            return;
          }
          device = picked;
        }
      } else if (usable.length === 1) {
        device = usable[0];
      } else {
        const picked = await pickDevice(usable);
        if (!picked) {
          return;
        }
        device = picked;
      }
    }
    await runCapture(device);
  }

  async function pickDevice(devices: DeviceInfo[]): Promise<DeviceInfo | undefined> {
    const items = devices.map((d) => ({
      label: d.name,
      description: `${d.platform} · ${d.id}`,
      device: d,
    }));
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: "Choose a device to capture",
    });
    return picked?.device;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand("mobileScreenshot.refreshDevices", refreshDevices),
    vscode.commands.registerCommand("mobileScreenshot.captureScreenshot", captureCommand),
    vscode.commands.registerCommand("mobileScreenshot.showGalleryPanel", async () => {
      await panel.show();
    }),
    vscode.commands.registerCommand("mobileScreenshot.openOutputFolder", openOutputFolder),
    vscode.commands.registerCommand("mobileScreenshot.openScreenshot", async (arg?: unknown) => {
      const meta = resolveMetaArg(arg);
      if (meta) {
        selectedFileName = meta.fileName;
        await broadcastSelected(meta.fileName);
        await panel.show();
      }
    }),
    vscode.commands.registerCommand("mobileScreenshot.revealScreenshot", async (arg?: unknown) => {
      const meta = resolveMetaArg(arg);
      if (meta) {
        await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(meta.filePath));
      }
    }),
    vscode.commands.registerCommand(
      "mobileScreenshot.copyScreenshotPath",
      async (arg?: unknown) => {
        const meta = resolveMetaArg(arg);
        if (meta) {
          await vscode.env.clipboard.writeText(meta.filePath);
        }
      },
    ),
    vscode.commands.registerCommand("mobileScreenshot.deleteScreenshot", async (arg?: unknown) => {
      const meta = resolveMetaArg(arg);
      if (meta) {
        await handleWebviewMessage({ type: "delete", fileName: meta.fileName });
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("mobileScreenshot")) {
        await scanGallery();
        await refreshDevices();
      }
    }),
  );

  // Pick up screenshots pulled into the folder outside this extension.
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.png");
  let scanTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleScan = (): void => {
    if (scanTimer) {
      clearTimeout(scanTimer);
    }
    scanTimer = setTimeout(() => {
      void scanGallery();
    }, 300);
  };
  watcher.onDidCreate(scheduleScan);
  watcher.onDidDelete(scheduleScan);
  context.subscriptions.push(watcher);

  void (async () => {
    await scanGallery();
    await refreshDevices();
  })();
}

export function deactivate(): void {
  // Nothing to tear down explicitly; disposables are tracked by VS Code.
}
