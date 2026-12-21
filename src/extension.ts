import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";
import { AndroidProvider, errorMessage } from "./devices/androidProvider";
import { NodeCommandRunner } from "./devices/commandRunner";
import { IosProvider } from "./devices/iosProvider";
import { deviceDisplayName, transportLabel } from "./devices/parsers";
import type { DeviceInfo, ProviderSettings, ScreenshotMeta } from "./devices/types";
import { AndroidWireless, pairFailureMessage, type QrPairingSession } from "./devices/wireless";
import {
  connectWirelessEndpoints,
  isUsableWifiDevice,
  SHORT_CONNECT_TIMEOUT_MS,
  waitForWirelessDevice,
} from "./devices/wirelessWait";
import { CaptureService } from "./services/captureService";
import { copyImageFiles } from "./services/imageClipboard";
import { buildGuideHtml } from "./views/guideHtml";
import type { DeviceNotice, WebviewScreenshot, WebviewToHostMessage } from "./views/messages";
import { ScreenshotsViewProvider, type WebviewHostDeps } from "./views/screenshotsView";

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
  const wireless = new AndroidWireless(runner, settings);

  function resolveOutputDirPath(): string {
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

  async function resolveOutputDir(): Promise<string> {
    return resolveOutputDirPath();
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

  const devicesState: { devices: DeviceInfo[]; notices: DeviceNotice[] } = {
    devices: [],
    notices: [],
  };
  let capturingDeviceId: string | undefined;
  let selectedFileName: string | undefined;
  let selectedDeviceId: string | undefined;
  let refreshingDevices = false;
  let pairingInProgress = false;
  let qrSequence = 0;
  let activeQr: { seq: number; session: QrPairingSession } | undefined;
  // A capture writes the PNG straight into the folder, so the file watcher
  // can spot it while it is still being written. Hold folder scans until the
  // capture is done and only show the finished image.
  let scanDeferred = false;
  // These stay false until the first phone check and first folder scan are
  // done. The screen shows a loader until then, not an empty message.
  let devicesReady = false;
  let galleryReady = false;

  // Load the gallery from last time, then match it with the files on disk.
  const persisted = context.globalState.get<ScreenshotMeta[]>(GALLERY_STATE_KEY, []);
  if (persisted.length > 0) {
    captureService.setGallery(persisted);
    selectedFileName = persisted[0]?.fileName;
  }
  function persistGallery(): void {
    void context.globalState.update(GALLERY_STATE_KEY, captureService.listScreenshots());
  }

  function localResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(context.extensionUri, "media"),
      context.globalStorageUri,
      // Also allow the screenshots folder itself. It can sit outside the workspace.
      vscode.Uri.file(resolveOutputDirPath()),
    ];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      roots.push(folder.uri);
    }
    return roots;
  }

  // Images go to the sidebar as data URIs, cached by file stamp. Very large
  // files fall back to a webview URI instead.
  const imageUriCache = new Map<string, { stamp: string; uri: string }>();
  const MAX_INLINE_IMAGE_BYTES = 4_000_000;

  async function toWebviewScreenshots(webview: vscode.Webview): Promise<WebviewScreenshot[]> {
    return Promise.all(
      captureService.listScreenshots().map(async (meta) => {
        const fallback = (): string =>
          webview.asWebviewUri(vscode.Uri.file(meta.filePath)).toString();
        try {
          const stat = await fs.stat(meta.filePath);
          const stamp = `${stat.mtimeMs}-${stat.size}`;
          const cached = imageUriCache.get(meta.filePath);
          if (cached?.stamp === stamp) {
            return { ...meta, webviewUri: cached.uri };
          }
          if (!stat.isFile() || stat.size > MAX_INLINE_IMAGE_BYTES) {
            return { ...meta, webviewUri: fallback() };
          }
          const bytes = await fs.readFile(meta.filePath);
          const mime = /\.jpe?g$/i.test(meta.filePath) ? "image/jpeg" : "image/png";
          const uri = `data:${mime};base64,${bytes.toString("base64")}`;
          imageUriCache.set(meta.filePath, { stamp, uri });
          return { ...meta, webviewUri: uri };
        } catch {
          return { ...meta, webviewUri: fallback() };
        }
      }),
    );
  }

  // Set a bit further down, once the sidebar view exists.
  let sidebarView: ScreenshotsViewProvider;

  async function broadcastScreenshots(): Promise<void> {
    await sidebarView?.refreshScreenshots();
  }
  async function broadcastDevices(): Promise<void> {
    await sidebarView?.refreshDevices();
  }
  async function broadcastCapturing(): Promise<void> {
    await sidebarView?.refreshCapturing();
  }
  async function broadcastSelected(fileName: string): Promise<void> {
    await sidebarView?.refreshSelected(fileName);
  }
  async function broadcastError(message: string): Promise<void> {
    await sidebarView?.showError(message);
  }
  async function broadcastWireless(): Promise<void> {
    const scan = await wireless.scan();
    await sidebarView?.post({
      type: "wireless",
      pairing: scan.pairing.map((s) => ({ name: s.name, address: s.address })),
      connect: scan.connect.map((s) => ({ name: s.name, address: s.address })),
    });
  }
  async function broadcastPairingStatus(
    status: "pairing" | "connecting" | "done" | "error",
    message?: string,
  ): Promise<void> {
    await sidebarView?.post({
      type: "pairingStatus",
      status,
      ...(message ? { message } : {}),
    });
  }

  async function broadcastQrPairing(
    status: "starting" | "waiting" | "connecting" | "unsupported" | "error",
    extra: {
      qr?: { size: number; path: string };
      message?: string;
    } = {},
  ): Promise<void> {
    await sidebarView?.post({ type: "qrPairing", status, ...extra });
  }

  function stopQrPairingFlow(): void {
    qrSequence += 1;
    const active = activeQr;
    activeQr = undefined;
    active?.session.stop();
  }

  function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function connectDiscoveredWireless(): Promise<void> {
    const scan = await wireless.scan();
    await connectWirelessEndpoints(
      scan.connect,
      (address, timeoutMs) => wireless.connect(address, timeoutMs),
      new Set<string>(),
      SHORT_CONNECT_TIMEOUT_MS,
    );
  }

  async function refreshDevicesForWait(): Promise<DeviceInfo[]> {
    while (refreshingDevices) {
      await delay(100);
    }
    await refreshDevices();
    return devicesState.devices;
  }

  async function waitForWirelessConnection(): Promise<DeviceInfo | undefined> {
    return waitForWirelessDevice({
      scan: () => wireless.scan(),
      connect: (address, timeoutMs) => wireless.connect(address, timeoutMs),
      refresh: refreshDevicesForWait,
      delay,
    });
  }

  async function pairWirelessPhone(code: string, endpoint?: string): Promise<void> {
    if (pairingInProgress) {
      return;
    }
    pairingInProgress = true;
    try {
      const cleanCode = String(code ?? "").replace(/\D/g, "");
      if (cleanCode.length !== 6) {
        await broadcastPairingStatus("error", "Enter the 6-digit code shown on your phone.");
        return;
      }
      await broadcastPairingStatus("pairing", "Pairing with your phone...");
      const result = await wireless.pair(cleanCode, endpoint?.trim() || undefined);
      if (!result.ok) {
        await broadcastPairingStatus("error", pairFailureMessage(result));
        return;
      }
      await broadcastPairingStatus("connecting", "Paired. Connecting to your phone...");
      const device = await waitForWirelessConnection();
      if (!device) {
        await broadcastPairingStatus(
          "error",
          "Paired, but the phone did not connect. Keep Wireless debugging on, then press Check again.",
        );
        return;
      }
      await broadcastPairingStatus(
        "done",
        device.state === "unauthorized"
          ? "Paired. Tap Allow on your phone to finish."
          : "Paired and connected.",
      );
    } finally {
      pairingInProgress = false;
    }
  }

  async function startQrPairingFlow(): Promise<void> {
    stopQrPairingFlow();
    const seq = qrSequence;
    await broadcastQrPairing("starting");
    const supported = await wireless.supportsQrPairing();
    if (seq !== qrSequence) {
      return;
    }
    if (!supported) {
      await broadcastQrPairing("unsupported");
      return;
    }
    const session = wireless.startQrPairing((qr) => {
      if (seq !== qrSequence) {
        return;
      }
      void broadcastQrPairing("waiting", { qr });
    });
    const active = { seq, session };
    activeQr = active;
    void session.done.then(async (result) => {
      if (seq !== qrSequence || activeQr !== active) {
        return;
      }
      activeQr = undefined;
      if (!result.ok) {
        if (result.reason !== "cancelled") {
          await broadcastQrPairing("error", { message: result.message });
        }
        return;
      }
      await broadcastPairingStatus("connecting", "Paired. Connecting to your phone...");
      const device = await waitForWirelessConnection();
      if (seq !== qrSequence) {
        return;
      }
      if (!device) {
        await broadcastQrPairing("error", {
          message:
            "Paired, but the phone did not connect. Keep Wireless debugging on, then press Check again.",
        });
        return;
      }
      await broadcastPairingStatus(
        "done",
        device.state === "unauthorized"
          ? "Paired. Tap Allow on your phone to finish."
          : "Paired and connected.",
      );
    });
  }

  async function runCapture(device: DeviceInfo): Promise<ScreenshotMeta | undefined> {
    selectedDeviceId = device.id;
    capturingDeviceId = device.id;
    await broadcastCapturing();
    try {
      let meta: ScreenshotMeta;
      try {
        meta = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Taking a screenshot from ${deviceDisplayName(device)}...`,
            cancellable: false,
          },
          () => captureService.capture(device),
        );
      } catch (err) {
        const message = errorMessage(err);
        await broadcastError(message);
        void vscode.window.showErrorMessage(`Mobile Screenshot: ${message}`);
        return undefined;
      }
      selectedFileName = meta.fileName;
      persistGallery();
      // Clear the pending card before the finished screenshot list goes out.
      capturingDeviceId = undefined;
      await broadcastCapturing();
      await broadcastScreenshots();
      await broadcastSelected(meta.fileName);
      // Do not wait for this popup. Waiting here kept the capture button
      // stuck on "Taking screenshot..." until the popup was dismissed.
      void vscode.window
        .showInformationMessage(`Saved ${meta.fileName}`, "Open photo")
        .then(async (action) => {
          if (action === "Open photo") {
            await vscode.env.openExternal(vscode.Uri.file(meta.filePath));
          }
        });
      return meta;
    } finally {
      if (capturingDeviceId !== undefined) {
        capturingDeviceId = undefined;
        await broadcastCapturing();
      }
      if (scanDeferred) {
        scanDeferred = false;
        void scanGallery();
      }
    }
  }

  function unavailableNotice(
    provider: (typeof providers)[number],
    reason?: string,
  ): DeviceNotice | undefined {
    if (provider.platformLabel === "iOS" && process.platform !== "darwin") {
      // iPhone support only exists on a Mac. No need to tell people this on
      // every start when they only use Android.
      return undefined;
    }
    if (
      provider.platformLabel === "Android" &&
      reason &&
      /ENOENT|not recognized|not found|no such file/i.test(reason)
    ) {
      return {
        label: "Android tools are not on this computer yet",
        detail: "Install the Android platform tools, then come back here.",
        showAdbInstallButton: true,
      };
    }
    return {
      label: `${provider.platformLabel} is not available right now`,
      detail: reason,
    };
  }

  async function refreshDevices(): Promise<void> {
    if (refreshingDevices) {
      return;
    }
    refreshingDevices = true;
    try {
      devicesState.devices = [];
      devicesState.notices = [];
      for (const provider of providers) {
        const availability = await provider.isAvailable();
        if (!availability.available) {
          const notice = unavailableNotice(provider, availability.reason);
          if (notice) {
            devicesState.notices.push(notice);
          }
          continue;
        }
        try {
          devicesState.devices.push(...(await provider.listDevices()));
        } catch (err) {
          devicesState.notices.push({
            label: `${provider.platformLabel} is not working right now`,
            detail: errorMessage(err),
          });
        }
      }
      if (!selectedDeviceId || !devicesState.devices.some((d) => d.id === selectedDeviceId)) {
        selectedDeviceId = devicesState.devices.find((d) => d.state === "device")?.id;
      }
      devicesReady = true;
      await broadcastDevices();
    } finally {
      refreshingDevices = false;
    }
  }

  async function scanGallery(): Promise<void> {
    if (capturingDeviceId !== undefined) {
      scanDeferred = true;
      return;
    }
    const dir = await resolveOutputDir();
    await captureService.scanOutputDir(dir);
    if (selectedFileName && !captureService.findByFileName(selectedFileName)) {
      selectedFileName = captureService.listScreenshots()[0]?.fileName;
    }
    galleryReady = true;
    persistGallery();
    await broadcastScreenshots();
  }

  async function openOutputFolder(): Promise<void> {
    const dir = await resolveOutputDir();
    await fs.mkdir(dir, { recursive: true });
    await vscode.env.openExternal(vscode.Uri.file(dir));
  }

  let guidePanel: vscode.WebviewPanel | undefined;
  function openGuide(): void {
    if (guidePanel) {
      guidePanel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "mobileScreenshot.guide",
      "Mobile Screenshot Guide",
      vscode.ViewColumn.One,
      { enableScripts: false, localResourceRoots: [] },
    );
    panel.webview.html = buildGuideHtml(panel.webview);
    panel.onDidDispose(() => {
      if (guidePanel === panel) {
        guidePanel = undefined;
      }
    });
    guidePanel = panel;
  }

  const resolveGalleryScreenshots = (fileNames: string[]): ScreenshotMeta[] => {
    const list = Array.isArray(fileNames) ? fileNames : [];
    const unique = [...new Set(list.filter((name) => typeof name === "string"))];
    return unique
      .map((fileName) => captureService.findByFileName(fileName))
      .filter((meta): meta is ScreenshotMeta => meta !== undefined);
  };

  async function handleWebviewMessage(message: WebviewToHostMessage): Promise<void> {
    switch (message.type) {
      case "capture": {
        const device = devicesState.devices.find((d) => d.id === message.deviceId);
        if (!device) {
          await broadcastError("That phone is not connected anymore. Checking again...");
          await refreshDevices();
          return;
        }
        await runCapture(device);
        return;
      }
      case "refreshDevices":
        await refreshDevices();
        if (!devicesState.devices.some(isUsableWifiDevice)) {
          await connectDiscoveredWireless();
          await refreshDevices();
        }
        return;
      case "scanWireless":
        await broadcastWireless();
        return;
      case "pairWireless":
        await pairWirelessPhone(message.code, message.endpoint);
        return;
      case "startQrPairing":
        await startQrPairingFlow();
        return;
      case "stopQrPairing":
        stopQrPairingFlow();
        return;
      case "openAndroidHelp":
        await vscode.env.openExternal(
          vscode.Uri.parse("https://developer.android.com/studio/run/device"),
        );
        return;
      case "selectDevice":
        selectedDeviceId = message.deviceId;
        return;
      case "selectScreenshot":
        selectedFileName = message.fileName;
        await broadcastSelected(message.fileName);
        return;
      case "openInOsViewer": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          selectedFileName = meta.fileName;
          await broadcastSelected(meta.fileName);
          await vscode.env.openExternal(vscode.Uri.file(meta.filePath));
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
          void vscode.window.showInformationMessage("Screenshot path copied.");
        }
        return;
      }
      case "copyImages": {
        const metas = resolveGalleryScreenshots(message.fileNames);
        if (metas.length === 0) {
          return;
        }
        try {
          await copyImageFiles(metas.map((meta) => meta.filePath));
          void vscode.window.showInformationMessage(
            metas.length === 1 ? "Image copied." : `${metas.length} images copied.`,
          );
        } catch (err) {
          const text = errorMessage(err);
          await broadcastError(text);
          void vscode.window.showErrorMessage(`Mobile Screenshot: ${text}`);
        }
        return;
      }
      case "delete": {
        const meta = captureService.findByFileName(message.fileName);
        if (meta) {
          const choice = await vscode.window.showWarningMessage(
            `Delete ${meta.fileName}? This cannot be undone.`,
            { modal: true },
            "Delete",
          );
          if (choice !== "Delete") {
            return;
          }
          await captureService.deleteScreenshot(meta);
          imageUriCache.delete(meta.filePath);
          if (selectedFileName === meta.fileName) {
            selectedFileName = captureService.listScreenshots()[0]?.fileName;
          }
          persistGallery();
          await broadcastScreenshots();
        }
        return;
      }
      case "deleteScreenshots": {
        const metas = resolveGalleryScreenshots(message.fileNames);
        if (metas.length === 0) {
          return;
        }
        const prompt =
          metas.length === 1
            ? `Delete ${metas[0].fileName}? This cannot be undone.`
            : `Delete ${metas.length} screenshots? This cannot be undone.`;
        const choice = await vscode.window.showWarningMessage(prompt, { modal: true }, "Delete");
        if (choice !== "Delete") {
          return;
        }
        try {
          for (const meta of metas) {
            await captureService.deleteScreenshot(meta);
            imageUriCache.delete(meta.filePath);
          }
        } catch (err) {
          const text = errorMessage(err);
          await broadcastError(text);
          void vscode.window.showErrorMessage(`Mobile Screenshot: ${text}`);
          return;
        }
        if (selectedFileName && !captureService.findByFileName(selectedFileName)) {
          selectedFileName = captureService.listScreenshots()[0]?.fileName;
        }
        persistGallery();
        await broadcastScreenshots();
        return;
      }
      case "openOutputFolder":
        await openOutputFolder();
        return;
      case "openAdbInstallPage":
        await vscode.env.openExternal(vscode.Uri.parse("https://developer.android.com/tools/adb"));
        return;
      case "openWebsite":
        await vscode.env.openExternal(vscode.Uri.parse("https://amitnarwal.com"));
        return;
      case "openGuide":
        openGuide();
        return;
      default:
        return;
    }
  }

  const webviewDeps: WebviewHostDeps = {
    extensionUri: context.extensionUri,
    getScreenshots: toWebviewScreenshots,
    getDevices: () => devicesState.devices,
    getNotices: () => devicesState.notices,
    getDevicesReady: () => devicesReady,
    getGalleryReady: () => galleryReady,
    getCapturingDeviceId: () => capturingDeviceId,
    getSelectedFileName: () => selectedFileName,
    getSelectedDeviceId: () => selectedDeviceId,
    localResourceRoots,
    onMessage: handleWebviewMessage,
    onViewDisposed: stopQrPairingFlow,
  };
  sidebarView = new ScreenshotsViewProvider(webviewDeps);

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
    if (typeof arg === "string") {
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
            "No phone found. Plug in your phone, turn on USB debugging, and unlock it.",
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
    selectedDeviceId = device.id;
    await runCapture(device);
  }

  async function pickDevice(devices: DeviceInfo[]): Promise<DeviceInfo | undefined> {
    const items = devices.map((d) => ({
      label: deviceDisplayName(d),
      description: `${transportLabel(d)}, ready`,
      device: d,
    }));
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: "Pick a phone",
    });
    return picked?.device;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand("mobileScreenshot.refreshDevices", refreshDevices),
    vscode.commands.registerCommand("mobileScreenshot.captureScreenshot", captureCommand),
    vscode.commands.registerCommand("mobileScreenshot.openOutputFolder", openOutputFolder),
    vscode.commands.registerCommand("mobileScreenshot.openGuide", openGuide),
    vscode.commands.registerCommand("mobileScreenshot.openScreenshot", async (arg?: unknown) => {
      const meta = resolveMetaArg(arg);
      if (meta) {
        selectedFileName = meta.fileName;
        await broadcastSelected(meta.fileName);
        await vscode.env.openExternal(vscode.Uri.file(meta.filePath));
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

  // Notice screenshots that other tools drop into the folder.
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.png");
  let scanTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleScan = (): void => {
    if (scanTimer) {
      clearTimeout(scanTimer);
    }
    scanTimer = setTimeout(() => {
      scanTimer = undefined;
      if (capturingDeviceId !== undefined) {
        scanDeferred = true;
        return;
      }
      void scanGallery();
    }, 300);
  };
  watcher.onDidCreate(scheduleScan);
  watcher.onDidDelete(scheduleScan);
  context.subscriptions.push(watcher);
  context.subscriptions.push({ dispose: () => stopQrPairingFlow() });

  // Check for phones again and again, so plugging one in is enough.
  const devicePoller = setInterval(() => {
    void refreshDevices();
  }, 8000);
  context.subscriptions.push({ dispose: () => clearInterval(devicePoller) });

  void (async () => {
    await scanGallery();
    await refreshDevices();
  })();
}

export function deactivate(): void {
  // Nothing to tear down explicitly; disposables are tracked by VS Code.
}
