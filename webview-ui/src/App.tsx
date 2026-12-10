import { useCallback, useEffect, useMemo, useState } from "react";
import type { DeviceInfo, HostToWebviewMessage, WebviewScreenshot } from "./types";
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

export default function App() {
  const [mode, setMode] = useState<"sidebar" | "panel">("sidebar");
  const [screenshots, setScreenshots] = useState<WebviewScreenshot[]>([]);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [selectedFileName, setSelectedFileName] = useState<string | undefined>();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>();
  const [capturingDeviceId, setCapturingDeviceId] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      const message = event.data;
      switch (message.type) {
        case "init":
          setMode(message.mode);
          setScreenshots(message.screenshots);
          setDevices(message.devices);
          setSelectedFileName(message.selectedFileName ?? message.screenshots[0]?.fileName);
          if (message.selectedDeviceId) {
            setSelectedDeviceId(message.selectedDeviceId);
          }
          setCapturingDeviceId(message.capturingDeviceId);
          break;
        case "screenshots":
          setScreenshots(message.screenshots);
          break;
        case "devices":
          setDevices(message.devices);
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

  const captureControls = (
    <div className="toolbar">
      <select
        aria-label="Device to capture from"
        className="device-select"
        value={selectedDeviceId ?? ""}
        disabled={capturing || usableDevices.length === 0}
        onChange={(e) => setSelectedDeviceId(e.target.value || undefined)}
      >
        {usableDevices.length === 0 ? (
          <option value="">No capturable device</option>
        ) : (
          usableDevices.map((d) => (
            <option key={`${d.platform}-${d.id}`} value={d.id}>
              {d.name} — {transportLabel(d)}
            </option>
          ))
        )}
      </select>
      <button
        type="button"
        className="primary"
        disabled={!selectedDeviceId || capturing}
        onClick={handleCapture}
      >
        {capturing ? "Capturing…" : "Capture"}
      </button>
      <button
        type="button"
        title="Refresh devices"
        aria-label="Refresh devices"
        onClick={() => post({ type: "refreshDevices" })}
      >
        ↻
      </button>
    </div>
  );

  const errorBanner = error ? (
    <div className="error-banner" role="alert">
      <span>{error}</span>
      <button type="button" aria-label="Dismiss error" onClick={() => setError(undefined)}>
        ×
      </button>
    </div>
  ) : null;

  if (mode === "sidebar") {
    return (
      <main className="app sidebar">
        {captureControls}
        {errorBanner}
        {screenshots.length === 0 ? (
          <div className="empty">
            <p>No screenshots yet.</p>
            <p className="muted">
              Connect a device, press Capture, and the pulled PNG will appear here (saved into your
              workspace screenshots folder).
            </p>
          </div>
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
                  {shot.deviceName} · {formatTime(shot.capturedAt)}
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
      {captureControls}
      {errorBanner}
      {screenshots.length === 0 || !selected ? (
        <div className="empty">
          <p>No screenshots captured yet.</p>
          <p className="muted">
            Use Capture above after connecting a device. Captured PNGs are saved to the screenshots
            folder configured in Settings.
          </p>
          <button type="button" onClick={() => post({ type: "openOutputFolder" })}>
            Open Screenshots Folder
          </button>
        </div>
      ) : (
        <>
          <div className="panel-body">
            <div className="stage">
              <img src={selected.webviewUri} alt={selected.fileName} />
            </div>
            <aside className="details">
              <h2>{selected.fileName}</h2>
              <dl>
                <dt>Device</dt>
                <dd>
                  {selected.deviceName} ({selected.platform})
                </dd>
                <dt>Captured</dt>
                <dd>{formatTime(selected.capturedAt)}</dd>
                {selected.width && selected.height ? (
                  <>
                    <dt>Size</dt>
                    <dd>
                      {selected.width} × {selected.height}px
                    </dd>
                  </>
                ) : null}
                <dt>File size</dt>
                <dd>{formatBytes(selected.sizeBytes)}</dd>
                <dt>Path</dt>
                <dd className="path">{selected.filePath}</dd>
              </dl>
              <div className="actions">
                <button
                  type="button"
                  onClick={() => post({ type: "openInEditor", fileName: selected.fileName })}
                >
                  Open in Editor
                </button>
                <button
                  type="button"
                  onClick={() => post({ type: "reveal", fileName: selected.fileName })}
                >
                  Reveal in Explorer
                </button>
                <button
                  type="button"
                  onClick={() => post({ type: "copyPath", fileName: selected.fileName })}
                >
                  Copy Path
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => post({ type: "delete", fileName: selected.fileName })}
                >
                  Delete
                </button>
                <button type="button" onClick={() => post({ type: "openOutputFolder" })}>
                  Open Folder
                </button>
              </div>
            </aside>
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
