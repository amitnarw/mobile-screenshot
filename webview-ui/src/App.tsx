import { useCallback, useEffect, useMemo, useState } from "react";
import type { DeviceInfo, DeviceNotice, HostToWebviewMessage, WebviewScreenshot } from "./types";
import { post } from "./vscode";

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function transportLabel(device: DeviceInfo): string {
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

function connectionWords(device: DeviceInfo): string {
  switch (device.transport) {
    case "usb":
    case "physical":
      return "connected with a USB cable";
    case "wifi":
      return "connected over Wi-Fi";
    case "emulator":
      return "emulator on this computer";
    case "simulator":
      return "simulator on this computer";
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

export default function App() {
  const [mode, setMode] = useState<"sidebar" | "panel">("sidebar");
  const [screenshots, setScreenshots] = useState<WebviewScreenshot[]>([]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [notices, setNotices] = useState<DeviceNotice[]>([]);
  const [selectedFileName, setSelectedFileName] = useState<string | undefined>();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>();
  const [capturingDeviceId, setCapturingDeviceId] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  // Until these are true, the screen shows loaders. Empty messages only
  // appear once a real check or scan has finished.
  const [ready, setReady] = useState(false);
  const [devicesReady, setDevicesReady] = useState(false);
  const [galleryReady, setGalleryReady] = useState(false);
  const [checkingAgain, setCheckingAgain] = useState(false);

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      const message = event.data;
      switch (message.type) {
        case "init":
          setReady(true);
          setMode(message.mode);
          setScreenshots(message.screenshots);
          setGalleryReady(message.galleryReady);
          setDevices(message.devices);
          setNotices(message.notices);
          setDevicesReady(message.devicesReady);
          setCheckingAgain(false);
          setSelectedFileName(message.selectedFileName ?? message.screenshots[0]?.fileName);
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
          setSelectedFileName(message.fileName);
          break;
        case "capturing":
          setCapturingDeviceId(message.deviceId);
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

  const usableDevices = useMemo(() => devices.filter((d) => d.state === "device"), [devices]);
  const blockedDevices = useMemo(() => devices.filter((d) => d.state !== "device"), [devices]);

  useEffect(() => {
    if (selectedDeviceId === undefined || !usableDevices.some((d) => d.id === selectedDeviceId)) {
      setSelectedDeviceId(usableDevices[0]?.id);
    }
  }, [usableDevices, selectedDeviceId]);

  const selected = useMemo(
    () => screenshots.find((s) => s.fileName === selectedFileName) ?? screenshots[0],
    [screenshots, selectedFileName],
  );

  const capturing = capturingDeviceId !== undefined;

  const handleCapture = useCallback(() => {
    if (selectedDeviceId) {
      post({ type: "capture", deviceId: selectedDeviceId });
    }
  }, [selectedDeviceId]);

  const selectedDevice = usableDevices.find((d) => d.id === selectedDeviceId);

  const deviceArea = (
    <div className="device-box">
      {usableDevices.length === 1 && selectedDevice ? (
        <p className="phone-line">
          <span className="status-dot" aria-hidden="true" />
          <strong>{selectedDevice.name}</strong>
          <span className="muted">{connectionWords(selectedDevice)}</span>
        </p>
      ) : null}
      {usableDevices.length > 1 ? (
        <label className="picker-label">
          Phone
          <select
            aria-label="Pick a phone"
            className="device-select"
            value={selectedDeviceId ?? ""}
            disabled={capturing}
            onChange={(e) => setSelectedDeviceId(e.target.value || undefined)}
          >
            {usableDevices.map((d) => (
              <option key={`${d.platform}-${d.id}`} value={d.id}>
                {d.name}, {transportLabel(d)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {!devicesReady ? (
        <p className="loader-line">
          <span className="spinner small" aria-hidden="true" />
          <span>Looking for your phone...</span>
        </p>
      ) : usableDevices.length > 0 ? (
        <button
          type="button"
          className="primary capture-btn"
          disabled={!selectedDeviceId || capturing}
          onClick={handleCapture}
        >
          {capturing ? "Taking screenshot..." : "Take screenshot"}
        </button>
      ) : (
        <div className="guide">
          <p>
            <strong>No phone found yet</strong>
          </p>
          {blockedDevices.map((d) => (
            <p key={`${d.platform}-${d.id}`} className="blocked-line">
              <strong>{d.name}.</strong> {stateWords(d)}
            </p>
          ))}
          <ol className="steps">
            <li>Plug your phone in with a USB cable.</li>
            <li>Turn on USB debugging in the phone developer options.</li>
            <li>Tap Allow on the phone if it asks.</li>
          </ol>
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
      )}
    </div>
  );

  const noticesArea =
    notices.length > 0 ? (
      <div className="notices">
        {notices.map((notice) => (
          <div className="notice" key={`${notice.label}-${notice.detail ?? ""}`}>
            <p>{notice.label}</p>
            {notice.detail ? <p className="muted">{notice.detail}</p> : null}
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

  if (mode === "sidebar") {
    return (
      <main className="app sidebar">
        {deviceArea}
        {errorBanner}
        {noticesArea}
        <h2 className="gallery-title">Screenshots</h2>
        {screenshots.length === 0 ? (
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
            {screenshots.map((shot) => (
              <button
                key={shot.fileName}
                type="button"
                className="thumb-card"
                title={shot.fileName}
                onClick={() => {
                  setSelectedFileName(shot.fileName);
                  post({ type: "openPanel", fileName: shot.fileName });
                }}
              >
                <img src={shot.webviewUri} alt={shot.fileName} />
                <span className="thumb-name">{shot.fileName}</span>
                <span className="thumb-meta">
                  {shot.platform !== "unknown"
                    ? `${shot.deviceName} · ${formatTime(shot.capturedAt)}`
                    : formatTime(shot.capturedAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="app panel">
      <div className="panel-top">
        {deviceArea}
        {noticesArea}
      </div>
      {errorBanner}
      {screenshots.length === 0 || !selected ? (
        galleryReady ? (
          <div className="empty">
            <p>No screenshots yet.</p>
            <p className="muted">Connect a phone, then press Take screenshot.</p>
            <button type="button" onClick={() => post({ type: "openOutputFolder" })}>
              Open screenshots folder
            </button>
          </div>
        ) : (
          <p className="loader-line">
            <span className="spinner small" aria-hidden="true" />
            <span>Loading screenshots...</span>
          </p>
        )
      ) : (
        <>
          <div className="preview">
            <div className="stage">
              <button
                type="button"
                className="stage-btn"
                title="Open photo"
                onClick={() => post({ type: "openInOsViewer", fileName: selected.fileName })}
              >
                <img src={selected.webviewUri} alt={selected.fileName} />
              </button>
            </div>
            <div className="preview-bar">
              <p className="preview-caption" title={selected.fileName}>
                {formatTime(selected.capturedAt)} · {formatBytes(selected.sizeBytes)}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => post({ type: "openInOsViewer", fileName: selected.fileName })}
                >
                  Open photo
                </button>
                <button
                  type="button"
                  onClick={() => post({ type: "copyPath", fileName: selected.fileName })}
                >
                  Copy path
                </button>
                <button
                  type="button"
                  onClick={() => post({ type: "reveal", fileName: selected.fileName })}
                >
                  Show in Explorer
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => post({ type: "delete", fileName: selected.fileName })}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
          <section className="thumb-strip" aria-label="All screenshots">
            {screenshots.map((shot) => (
              <button
                key={shot.fileName}
                type="button"
                className={
                  shot.fileName === selected.fileName ? "strip-thumb active" : "strip-thumb"
                }
                title={shot.fileName}
                onClick={() => {
                  setSelectedFileName(shot.fileName);
                  post({ type: "selectScreenshot", fileName: shot.fileName });
                }}
              >
                <img src={shot.webviewUri} alt="" />
              </button>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
