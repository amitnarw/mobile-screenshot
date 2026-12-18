import type { DeviceInfo } from "./types";
import type { WirelessEndpoint, WirelessScan } from "./wireless";

/** Keep one dead Wi-Fi endpoint from holding up the whole wait. */
export const SHORT_CONNECT_TIMEOUT_MS = 3000;

export function isUsableWifiDevice(device: DeviceInfo): boolean {
  return (
    device.platform === "android" &&
    device.transport === "wifi" &&
    (device.state === "device" || device.state === "unauthorized")
  );
}

export interface WirelessWaitDeps {
  scan(): Promise<WirelessScan>;
  connect(address: string, timeoutMs: number): Promise<boolean>;
  refresh(): Promise<DeviceInfo[]>;
  delay(ms: number): Promise<void>;
  now?(): number;
}

export interface WirelessWaitOptions {
  connectTimeoutMs?: number;
  settleDelayMs?: number;
  retryDelayMs?: number;
  attempts?: number;
  totalWaitMs?: number;
}

/**
 * Try newly discovered connect endpoints at the same time. A dead endpoint
 * can take 20 seconds to time out, so never wait on them one by one. Stop as
 * soon as one endpoint connects, and remember endpoints that were already
 * tried so a retry does not hit the same dead address again.
 */
export async function connectWirelessEndpoints(
  endpoints: WirelessEndpoint[],
  connect: (address: string, timeoutMs: number) => Promise<boolean>,
  tried: Set<string>,
  timeoutMs: number,
): Promise<void> {
  const fresh = endpoints.filter((endpoint) => !tried.has(endpoint.address));
  for (const endpoint of fresh) {
    tried.add(endpoint.address);
  }
  if (fresh.length === 0) {
    return;
  }

  await new Promise<void>((resolve) => {
    let remaining = fresh.length;
    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      resolve();
    };
    for (const endpoint of fresh) {
      void Promise.resolve()
        .then(() => connect(endpoint.address, timeoutMs))
        .then((ok) => {
          if (ok) {
            finish();
            return;
          }
          remaining -= 1;
          if (remaining === 0) {
            finish();
          }
        })
        .catch(() => {
          remaining -= 1;
          if (remaining === 0) {
            finish();
          }
        });
    }
  });
}

/** After pairing, find the phone that is now connected over Wi-Fi. */
export async function waitForWirelessDevice(
  deps: WirelessWaitDeps,
  options: WirelessWaitOptions = {},
): Promise<DeviceInfo | undefined> {
  const now = deps.now ?? Date.now;
  const connectTimeoutMs = options.connectTimeoutMs ?? SHORT_CONNECT_TIMEOUT_MS;
  const settleDelayMs = options.settleDelayMs ?? 400;
  const retryDelayMs = options.retryDelayMs ?? 600;
  const attempts = options.attempts ?? 4;
  const totalWaitMs = options.totalWaitMs ?? 12_000;
  const started = now();
  const tried = new Set<string>();

  // Pairing often auto-connects the phone. Check before running extra connects.
  const already = (await deps.refresh()).find(isUsableWifiDevice);
  if (already) {
    return already;
  }

  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      await deps.delay(retryDelayMs);
      if (now() - started >= totalWaitMs) {
        break;
      }
    }
    const scan = await deps.scan();
    await connectWirelessEndpoints(scan.connect, deps.connect, tried, connectTimeoutMs);
    await deps.delay(settleDelayMs);
    const found = (await deps.refresh()).find(isUsableWifiDevice);
    if (found) {
      return found;
    }
    if (now() - started >= totalWaitMs) {
      break;
    }
  }
  return undefined;
}
