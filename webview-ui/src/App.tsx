import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  DeviceInfo,
  DeviceNotice,
  HostToWebviewMessage,
  WebviewScreenshot,
  WirelessEndpoint,
} from "./types";
import { post } from "./vscode";

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function connectionWords(device: DeviceInfo): string {
  switch (device.transport) {
    case "usb":
    case "physical":
      return "connected with a USB cable";
    case "wifi":
      return "connected over Wi-Fi";
    case "emulator":
    case "simulator":
      return "on this computer";
    default:
      return "connected";
  }
}

function stateWords(device: DeviceInfo): string {
  switch (device.state) {
    case "unauthorized":
      return "Tap Allow on the phone to let this computer in.";
    case "offline":
      return "The phone is not responding. Unplug it and plug it back in.";
    case "locked":
      return "Unlock the phone first.";
    default:
      return "This computer cannot talk to the phone right now.";
  }
}

// Emulators show as Emulator, with the model name in brackets next to it.
function deviceTitle(device: DeviceInfo): string {
  return device.transport === "emulator" ? "Emulator" : device.name;
}

function deviceBracket(device: DeviceInfo): string | undefined {
  if (device.transport !== "emulator") {
    return undefined;
  }
  const detail = device.model ?? device.name;
  return detail && detail !== "Emulator" ? detail : undefined;
}

function screenshotDeviceLabel(shot: WebviewScreenshot): string | undefined {
  if (shot.platform === "unknown" || !shot.deviceName || shot.deviceName === shot.fileName) {
    return undefined;
  }
  if (shot.deviceId.startsWith("emulator-") || /^sdk\s/i.test(shot.deviceName)) {
    return shot.deviceName === "Emulator" ? "Emulator" : `Emulator (${shot.deviceName})`;
  }
  return shot.deviceName;
}

type QrUiState =
  | { status: "idle" | "starting" }
  | { status: "waiting"; size: number; path: string }
  | { status: "error"; message: string };

function QrCode({ size, path }: { size: number; path: string }) {
  return (
    <div className="qr-frame" role="img" aria-label="QR code to pair your phone">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        aria-hidden="true"
        focusable="false"
      >
        <rect width={size} height={size} fill="#ffffff" />
        <path d={path} fill="#111111" />
      </svg>
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m4 12.5 5 5L20 6.5" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function OpenIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

function ThumbImage({ src, alt }: { src: string; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | undefined>();

  if (failedSrc === src) {
    return <span className="thumb-broken">Preview unavailable</span>;
  }
  return <img src={src} alt={alt} onError={() => setFailedSrc(src)} />;
}

function InfoIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="11" x2="12" y2="16" />
      <circle cx="12" cy="8" r="0.6" fill="currentColor" />
    </svg>
  );
}

export default function App() {
  const [screenshots, setScreenshots] = useState<WebviewScreenshot[]>([]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [notices, setNotices] = useState<DeviceNotice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>();
  const [capturingDeviceId, setCapturingDeviceId] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  // Until these are true, the screen shows loaders. Empty messages only
  // appear once a real check or scan has finished.
  const [ready, setReady] = useState(false);
  const [devicesReady, setDevicesReady] = useState(false);
  const [galleryReady, setGalleryReady] = useState(false);
  const [checkingAgain, setCheckingAgain] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(() => new Set());
  const [wirelessOpen, setWirelessOpen] = useState(false);
  const [wirelessPairing, setWirelessPairing] = useState<WirelessEndpoint[]>([]);
  const [pairMode, setPairMode] = useState<"qr" | "code">("qr");
  const [qrState, setQrState] = useState<QrUiState>({ status: "idle" });
  const [qrUnsupported, setQrUnsupported] = useState(false);
  const [helpOpen, setHelpOpen] = useState(true);
  const [pairCode, setPairCode] = useState("");
  const [manualMode, setManualMode] = useState(false);
  const [manualAddress, setManualAddress] = useState("");
  const [pairStatus, setPairStatus] = useState<
    "idle" | "pairing" | "connecting" | "done" | "error"
  >("idle");
  const [pairMessage, setPairMessage] = useState<string | undefined>();

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      const message = event.data;
      switch (message.type) {
        case "init":
          setReady(true);
          setScreenshots(message.screenshots);
          setGalleryReady(message.galleryReady);
          setDevices(message.devices);
          setNotices(message.notices);
          setDevicesReady(message.devicesReady);
          setCheckingAgain(false);
          if (message.selectedDeviceId) {
            setSelectedDeviceId(message.selectedDeviceId);
          }
          setCapturingDeviceId(message.capturingDeviceId);
          break;
        case "screenshots":
          setScreenshots(message.screenshots);
          setGalleryReady(message.galleryReady);
          break;
        case "devices":
          setDevices(message.devices);
          setNotices(message.notices);
          setDevicesReady(message.devicesReady);
          setCheckingAgain(false);
          if (message.selectedDeviceId) {
            setSelectedDeviceId(message.selectedDeviceId);
          }
          break;
        case "selected":
          // The host tracks the last opened photo. The screen needs no
          // copy of it, since every photo carries its own buttons now.
          break;
        case "capturing":
          setCapturingDeviceId(message.deviceId);
          break;
        case "wireless":
          setWirelessPairing(message.pairing);
          break;
        case "pairingStatus":
          setPairStatus(message.status);
          setPairMessage(message.message);
          if (message.status === "done") {
            post({ type: "stopQrPairing" });
            setWirelessOpen(false);
            setPairMode("qr");
            setQrState({ status: "idle" });
            setQrUnsupported(false);
            setPairCode("");
            setManualMode(false);
            setManualAddress("");
          }
          break;
        case "qrPairing":
          if (message.status === "unsupported") {
            setQrUnsupported(true);
            setPairMode("code");
            setQrState({ status: "idle" });
            setPairStatus("idle");
            setPairMessage(undefined);
          } else if (message.status === "starting") {
            setQrState({ status: "starting" });
          } else if (message.status === "waiting" && message.qr) {
            setQrState({ status: "waiting", size: message.qr.size, path: message.qr.path });
          } else if (message.status === "error") {
            setQrState({
              status: "error",
              message: message.message ?? "QR pairing did not work. Try a new code.",
            });
            setPairStatus("idle");
            setPairMessage(undefined);
          }
          break;
        case "error":
          setError(message.message);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    post({ type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!pickerOpen) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen]);

  // Keep the selection in step with the photos that are still there.
  useEffect(() => {
    setSelectedFiles((current) => {
      if (current.size === 0) {
        return current;
      }
      const present = new Set(screenshots.map((shot) => shot.fileName));
      const next = new Set([...current].filter((fileName) => present.has(fileName)));
      return next.size === current.size ? current : next;
    });
  }, [screenshots]);

  const usableDevices = useMemo(() => devices.filter((d) => d.state === "device"), [devices]);
  const blockedDevices = useMemo(() => devices.filter((d) => d.state !== "device"), [devices]);

  useEffect(() => {
    if (selectedDeviceId === undefined || !usableDevices.some((d) => d.id === selectedDeviceId)) {
      setSelectedDeviceId(usableDevices[0]?.id);
    }
  }, [usableDevices, selectedDeviceId]);

  // Watch for the phone's pairing dialog while the Wi-Fi panel is open.
  useEffect(() => {
    if (!wirelessOpen) {
      return;
    }
    const scan = () => post({ type: "scanWireless" });
    scan();
    const timer = setInterval(scan, 2000);
    return () => clearInterval(timer);
  }, [wirelessOpen]);

  // Close the Wi-Fi panel as soon as a phone connects.
  useEffect(() => {
    if (usableDevices.length > 0 && wirelessOpen) {
      post({ type: "stopQrPairing" });
      setWirelessOpen(false);
      setPairStatus("idle");
      setPairMessage(undefined);
      setQrState({ status: "idle" });
    }
  }, [usableDevices.length, wirelessOpen]);

  const capturing = capturingDeviceId !== undefined;
  const pairBusy = pairStatus === "pairing" || pairStatus === "connecting";

  const startQr = useCallback(() => {
    setQrState({ status: "starting" });
    setPairStatus("idle");
    setPairMessage(undefined);
    post({ type: "startQrPairing" });
  }, []);

  const switchMode = useCallback(
    (mode: "qr" | "code") => {
      if (mode === pairMode) {
        return;
      }
      setPairMode(mode);
      setPairStatus("idle");
      setPairMessage(undefined);
      if (mode === "qr") {
        startQr();
      } else {
        post({ type: "stopQrPairing" });
        setQrState({ status: "idle" });
      }
    },
    [pairMode, startQr],
  );

  const openWireless = useCallback(() => {
    setWirelessOpen(true);
    setPairStatus("idle");
    setPairMessage(undefined);
    setPairMode("qr");
    setQrState({ status: "starting" });
    setQrUnsupported(false);
    setHelpOpen(true);
    setPairCode("");
    setManualMode(false);
    setManualAddress("");
    setWirelessPairing([]);
    post({ type: "startQrPairing" });
  }, []);

  const closeWireless = useCallback(() => {
    post({ type: "stopQrPairing" });
    setWirelessOpen(false);
    setPairStatus("idle");
    setPairMessage(undefined);
    setQrState({ status: "idle" });
  }, []);

  const submitPair = useCallback(() => {
    if (pairBusy) {
      return;
    }
    if (pairCode.length !== 6) {
      setPairStatus("error");
      setPairMessage("Enter the 6-digit code shown on your phone.");
      return;
    }
    setPairStatus("pairing");
    setPairMessage("Pairing with your phone...");
    const endpoint = manualMode ? manualAddress.trim() : "";
    post({
      type: "pairWireless",
      code: pairCode,
      ...(endpoint ? { endpoint } : {}),
    });
  }, [pairBusy, pairCode, manualMode, manualAddress]);

  const handleCapture = useCallback(() => {
    if (selectedDeviceId) {
      // Show the loading card right away, before the host replies.
      setCapturingDeviceId(selectedDeviceId);
      post({ type: "capture", deviceId: selectedDeviceId });
    }
  }, [selectedDeviceId]);

  const pickDevice = useCallback((deviceId: string) => {
    setSelectedDeviceId(deviceId);
    setPickerOpen(false);
    post({ type: "selectDevice", deviceId });
  }, []);

  const openShot = useCallback((fileName: string) => {
    post({ type: "selectScreenshot", fileName });
    post({ type: "openInOsViewer", fileName });
  }, []);

  const toggleSelected = useCallback((fileName: string) => {
    setSelectedFiles((current) => {
      const next = new Set(current);
      if (next.has(fileName)) {
        next.delete(fileName);
      } else {
        next.add(fileName);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedFiles(new Set());
  }, []);

  const allSelected = screenshots.length > 0 && selectedFiles.size === screenshots.length;

  const toggleSelectAll = useCallback(() => {
    setSelectedFiles((current) => {
      if (screenshots.length > 0 && current.size === screenshots.length) {
        return new Set();
      }
      return new Set(screenshots.map((shot) => shot.fileName));
    });
  }, [screenshots]);

  const selectedFileNames = useCallback(
    () =>
      screenshots.filter((shot) => selectedFiles.has(shot.fileName)).map((shot) => shot.fileName),
    [screenshots, selectedFiles],
  );

  const copySelected = useCallback(() => {
    const fileNames = selectedFileNames();
    if (fileNames.length > 0) {
      post({ type: "copyImages", fileNames });
    }
  }, [selectedFileNames]);

  const deleteSelected = useCallback(() => {
    const fileNames = selectedFileNames();
    if (fileNames.length > 0) {
      post({ type: "deleteScreenshots", fileNames });
    }
  }, [selectedFileNames]);

  const selectedDevice = usableDevices.find((d) => d.id === selectedDeviceId);

  const phoneTexts = (device: DeviceInfo) => (
    <span className="phone-texts">
      <span className="phone-title">
        <strong>{deviceTitle(device)}</strong>
        {deviceBracket(device) ? <span className="muted"> ({deviceBracket(device)})</span> : null}
      </span>
      <span className="phone-sub muted">{connectionWords(device)}</span>
    </span>
  );

  const deviceArea = (
    <div className="device-box">
      <span className="section-label">Phone</span>
      {!devicesReady ? (
        <p className="loader-line">
          <span className="spinner small" aria-hidden="true" />
          <span>Looking for your phone...</span>
        </p>
      ) : usableDevices.length > 0 && selectedDevice ? (
        <>
          <div className="picker-wrap">
            {usableDevices.length > 1 ? (
              <button
                type="button"
                className="phone-card phone-trigger"
                aria-haspopup="listbox"
                aria-expanded={pickerOpen}
                disabled={capturing}
                onClick={() => setPickerOpen((open) => !open)}
              >
                <span className="phone-icon">
                  <PhoneIcon />
                </span>
                {phoneTexts(selectedDevice)}
                <span className="phone-chev">
                  <ChevronDownIcon />
                </span>
              </button>
            ) : (
              <div className="phone-card">
                <span className="phone-icon">
                  <PhoneIcon />
                </span>
                {phoneTexts(selectedDevice)}
                <span className="status-dot" aria-hidden="true" title="Ready" />
              </div>
            )}
            {pickerOpen && usableDevices.length > 1 ? (
              <>
                <button
                  type="button"
                  className="picker-backdrop"
                  aria-label="Close phone list"
                  onClick={() => setPickerOpen(false)}
                />
                <div className="phone-menu" role="listbox" aria-label="Pick a phone">
                  {usableDevices.map((d) => {
                    const isPicked = d.id === selectedDevice.id;
                    return (
                      <button
                        key={`${d.platform}-${d.id}`}
                        type="button"
                        role="option"
                        aria-selected={isPicked}
                        className={isPicked ? "phone-option picked" : "phone-option"}
                        onClick={() => pickDevice(d.id)}
                      >
                        <span className="option-check">{isPicked ? <CheckIcon /> : null}</span>
                        {phoneTexts(d)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="phone-refresh"
                    disabled={checkingAgain}
                    onClick={() => {
                      setCheckingAgain(true);
                      post({ type: "refreshDevices" });
                    }}
                  >
                    <span className="option-check">
                      <RefreshIcon />
                    </span>
                    {checkingAgain ? "Checking..." : "Refresh devices"}
                  </button>
                </div>
              </>
            ) : null}
          </div>
          <button
            type="button"
            className="primary capture-btn"
            disabled={!selectedDeviceId || capturing}
            onClick={handleCapture}
          >
            {capturing ? "Taking screenshot..." : "Take screenshot"}
          </button>
        </>
      ) : wirelessOpen ? (
        <div className="wireless-panel">
          <div className="wireless-head">
            <strong>Connect over Wi-Fi</strong>
            <button type="button" className="link-btn" onClick={closeWireless}>
              Cancel
            </button>
          </div>
          <details
            className="first-time"
            open={helpOpen}
            onToggle={(event) => setHelpOpen(event.currentTarget.open)}
          >
            <summary>First time on Android?</summary>
            <ol className="steps">
              <li>
                Open <strong>Settings &gt; About phone</strong> and tap{" "}
                <strong>Build number</strong> 7 times. On Samsung, Build number is under{" "}
                <strong>Software information</strong>.
              </li>
              <li>
                Open <strong>Developer options</strong> and turn on{" "}
                <strong>Wireless debugging</strong>.
              </li>
              <li>
                In <strong>Wireless debugging</strong>, tap{" "}
                <strong>Pair device with QR code</strong>.
              </li>
              <li>
                Keep the phone and computer on the same Wi-Fi. Guest and office Wi-Fi often blocks
                phone discovery.
              </li>
            </ol>
            <p className="first-time-note">
              A USB cable is easier for first setup: plug in, turn on USB debugging, and tap Allow.
            </p>
            <button
              type="button"
              className="link-btn"
              onClick={() => post({ type: "openAndroidHelp" })}
            >
              Android&apos;s official setup steps
            </button>
          </details>
          <div className="mode-tabs" role="tablist" aria-label="Pairing method">
            <button
              type="button"
              role="tab"
              aria-selected={pairMode === "qr"}
              className={pairMode === "qr" ? "mode-tab active" : "mode-tab"}
              disabled={qrUnsupported && pairMode !== "qr"}
              onClick={() => switchMode("qr")}
            >
              QR code
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pairMode === "code"}
              className={pairMode === "code" ? "mode-tab active" : "mode-tab"}
              onClick={() => switchMode("code")}
            >
              Pairing code
            </button>
          </div>
          {pairMode === "qr" ? (
            <div className="qr-pairing" role="tabpanel">
              {pairStatus === "connecting" ? (
                <p className="loader-line">
                  <span className="spinner small" aria-hidden="true" />
                  <span>{pairMessage ?? "Paired. Connecting to your phone..."}</span>
                </p>
              ) : qrState.status === "error" ? (
                <>
                  <p className="pair-error" role="alert">
                    {qrState.message}
                  </p>
                  <div className="guide-actions">
                    <button type="button" className="primary" onClick={startQr}>
                      Show a new code
                    </button>
                    <button type="button" onClick={() => switchMode("code")}>
                      Use a pairing code
                    </button>
                    <button type="button" onClick={() => post({ type: "refreshDevices" })}>
                      Check again
                    </button>
                  </div>
                </>
              ) : qrState.status === "waiting" ? (
                <>
                  <p className="wireless-found">
                    On your phone, open <strong>Wireless debugging</strong> and tap{" "}
                    <strong>Pair device with QR code</strong>. Point the phone at this code.
                  </p>
                  <QrCode size={qrState.size} path={qrState.path} />
                  <p className="loader-line">
                    <span className="spinner small" aria-hidden="true" />
                    <span>Waiting for your phone...</span>
                  </p>
                </>
              ) : (
                <p className="loader-line">
                  <span className="spinner small" aria-hidden="true" />
                  <span>Making a QR code...</span>
                </p>
              )}
            </div>
          ) : (
            <div className="code-pairing" role="tabpanel">
              {qrUnsupported ? (
                <div className="qr-note">
                  <p>
                    QR pairing needs Android SDK Platform-Tools 37.0.3 or newer. Update it, or use a
                    pairing code below.
                  </p>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => post({ type: "openAdbInstallPage" })}
                  >
                    Download Android tools
                  </button>
                </div>
              ) : null}
              <ol className="steps">
                <li>
                  On your phone, open <strong>Wireless debugging</strong> and tap{" "}
                  <strong>Pair device with pairing code</strong>. Keep that screen open.
                </li>
              </ol>
              {wirelessPairing.length > 0 ? (
                <p className="wireless-found">
                  Phone found. Enter the 6-digit code shown on your phone.
                </p>
              ) : (
                <p className="loader-line">
                  <span className="spinner small" aria-hidden="true" />
                  <span>Looking for your phone...</span>
                </p>
              )}
              <form
                className="pair-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitPair();
                }}
              >
                <input
                  className="code-input"
                  aria-label="6-digit pairing code"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={pairCode}
                  disabled={pairBusy}
                  onChange={(event) =>
                    setPairCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                />
                <button
                  type="submit"
                  className="primary"
                  disabled={pairBusy || pairCode.length !== 6}
                >
                  {pairBusy ? "Pairing..." : "Pair"}
                </button>
              </form>
              {manualMode ? (
                <input
                  className="address-input"
                  aria-label="Pairing address"
                  autoComplete="off"
                  placeholder="IP:port from pairing dialog"
                  value={manualAddress}
                  disabled={pairBusy}
                  onChange={(event) => setManualAddress(event.target.value)}
                />
              ) : (
                <button type="button" className="link-btn" onClick={() => setManualMode(true)}>
                  Enter pairing address manually
                </button>
              )}
              {pairMessage ? (
                <p
                  className={pairStatus === "error" ? "pair-error" : "pair-progress"}
                  role={pairStatus === "error" ? "alert" : "status"}
                >
                  {pairMessage}
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <div className="guide">
          <p>
            <strong>No phone found yet</strong>
          </p>
          {blockedDevices.map((d) => (
            <p key={`${d.platform}-${d.id}`} className="blocked-line">
              <strong>{deviceTitle(d)}.</strong> {stateWords(d)}
            </p>
          ))}
          <ol className="steps">
            <li>Plug your phone in with a USB cable.</li>
            <li>Turn on USB debugging in the phone developer options.</li>
            <li>Tap Allow on the phone if it asks.</li>
          </ol>
          <div className="guide-actions">
            <button type="button" className="primary" onClick={openWireless}>
              Connect over Wi-Fi
            </button>
            <button
              type="button"
              disabled={checkingAgain}
              onClick={() => {
                setCheckingAgain(true);
                post({ type: "refreshDevices" });
              }}
            >
              {checkingAgain ? "Checking..." : "Check again"}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const noticesArea =
    notices.length > 0 ? (
      <div className="notices">
        {notices.map((notice) => (
          <div className="notice-line" key={`${notice.label}-${notice.detail ?? ""}`}>
            <span className="notice-icon">
              <InfoIcon />
            </span>
            <p>
              <span>{notice.label}.</span>{" "}
              {notice.detail ? <span className="muted">{notice.detail}</span> : null}
            </p>
            {notice.showAdbInstallButton ? (
              <button type="button" onClick={() => post({ type: "openAdbInstallPage" })}>
                Install Android tools
              </button>
            ) : null}
          </div>
        ))}
      </div>
    ) : null;

  const errorBanner = error ? (
    <div className="error-banner" role="alert">
      <span>{error}</span>
      <button type="button" aria-label="Close" onClick={() => setError(undefined)}>
        ×
      </button>
    </div>
  ) : null;

  if (!ready) {
    return (
      <main className="app loader-screen">
        <span className="spinner" aria-hidden="true" />
        <p>Loading...</p>
      </main>
    );
  }

  return (
    <main className="app sidebar">
      {deviceArea}
      {errorBanner}
      {noticesArea}
      <section className="gallery-box">
        <div className="gallery-head">
          <h2 className="gallery-title">Screenshots</h2>
          {screenshots.length > 0 ? (
            <button type="button" className="link-btn" onClick={toggleSelectAll}>
              {allSelected ? "Select none" : "Select all"}
            </button>
          ) : null}
        </div>
        {selectedFiles.size > 0 && screenshots.length > 0 ? (
          <div className="select-bar" role="toolbar" aria-label="Selected photos actions">
            <span className="select-count">{selectedFiles.size} selected</span>
            <button type="button" className="primary" onClick={copySelected}>
              Copy images
            </button>
            <button type="button" className="danger" onClick={deleteSelected}>
              Delete
            </button>
            <button type="button" onClick={clearSelection}>
              Clear
            </button>
          </div>
        ) : null}
        {screenshots.length === 0 && !capturing ? (
          galleryReady ? (
            <div className="empty">
              <p>No screenshots yet.</p>
              <p className="muted">Press Take screenshot above and the photo will show up here.</p>
            </div>
          ) : (
            <p className="loader-line">
              <span className="spinner small" aria-hidden="true" />
              <span>Loading screenshots...</span>
            </p>
          )
        ) : (
          <div className="thumb-grid">
            {capturing ? (
              <div className="thumb-card pending">
                <div className="thumb-media pending-media" role="status" aria-live="polite">
                  <span className="spinner" aria-hidden="true" />
                  <span className="pending-label">Taking screenshot...</span>
                </div>
              </div>
            ) : null}
            {screenshots.map((shot) => {
              const label = screenshotDeviceLabel(shot);
              const isSelected = selectedFiles.has(shot.fileName);
              return (
                <div
                  key={shot.fileName}
                  className={isSelected ? "thumb-card selected" : "thumb-card"}
                >
                  <div className="thumb-media">
                    <button
                      type="button"
                      className="thumb-open"
                      title={shot.fileName}
                      aria-label={`Open ${shot.fileName}`}
                      onClick={() => openShot(shot.fileName)}
                    >
                      <ThumbImage src={shot.webviewUri} alt={shot.fileName} />
                    </button>
                    <label
                      className={isSelected ? "thumb-check checked" : "thumb-check"}
                      title={isSelected ? "Unselect photo" : "Select photo"}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        aria-label={`Select ${shot.fileName}`}
                        onChange={() => toggleSelected(shot.fileName)}
                      />
                      {isSelected ? <CheckIcon /> : null}
                    </label>
                  </div>
                  <span className="thumb-name">{shot.fileName}</span>
                  <span className="thumb-meta">
                    {label
                      ? `${label} · ${formatTime(shot.capturedAt)}`
                      : formatTime(shot.capturedAt)}
                  </span>
                  <div className="thumb-actions">
                    <button
                      type="button"
                      className="primary"
                      title="Open photo"
                      aria-label="Open photo"
                      onClick={() => post({ type: "openInOsViewer", fileName: shot.fileName })}
                    >
                      <OpenIcon />
                    </button>
                    <button
                      type="button"
                      title="Copy path"
                      aria-label="Copy path"
                      onClick={() => post({ type: "copyPath", fileName: shot.fileName })}
                    >
                      <CopyIcon />
                    </button>
                    <button
                      type="button"
                      title="Show in folder"
                      aria-label="Show in folder"
                      onClick={() => post({ type: "reveal", fileName: shot.fileName })}
                    >
                      <FolderIcon />
                    </button>
                    <button
                      type="button"
                      className="danger"
                      title="Delete"
                      aria-label="Delete"
                      onClick={() => post({ type: "delete", fileName: shot.fileName })}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <div className="guide-footer">
        <button type="button" className="link-btn" onClick={() => post({ type: "openGuide" })}>
          How to use this extension
        </button>
      </div>
    </main>
  );
}
