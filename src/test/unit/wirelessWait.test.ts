import { describe, expect, it } from "vitest";
import type { DeviceInfo } from "../../devices/types";
import type { WirelessEndpoint } from "../../devices/wireless";
import {
  connectWirelessEndpoints,
  isUsableWifiDevice,
  waitForWirelessDevice,
} from "../../devices/wirelessWait";

function endpoint(address: string): WirelessEndpoint {
  return { name: "adb-test", kind: "connect", address };
}

function wifiPhone(id = "adb-000153573001131-fHksa7._adb-tls-connect._tcp"): DeviceInfo {
  return {
    id,
    name: "A024",
    platform: "android",
    state: "device",
    transport: "wifi",
  };
}

const noDelay = async (): Promise<void> => undefined;

describe("waitForWirelessDevice", () => {
  it("returns an already connected phone without running adb connect", async () => {
    let scans = 0;
    let connects = 0;
    const phone = wifiPhone();
    const result = await waitForWirelessDevice({
      scan: async () => {
        scans += 1;
        return { pairing: [], connect: [] };
      },
      connect: async () => {
        connects += 1;
        return true;
      },
      refresh: async () => [phone],
      delay: noDelay,
    });

    expect(result).toBe(phone);
    expect(scans).toBe(0);
    expect(connects).toBe(0);
  });

  it("does not wait for a dead endpoint when another connect works", async () => {
    const dead = endpoint("192.168.0.242:37263");
    const live = endpoint("192.168.0.244:33649");
    let scans = 0;
    let connected = false;
    const connects: string[] = [];
    const phone = wifiPhone();

    const result = await waitForWirelessDevice(
      {
        scan: async () => {
          scans += 1;
          return { pairing: [], connect: [dead, live] };
        },
        connect: async (address) => {
          connects.push(address);
          if (address === live.address) {
            connected = true;
            return true;
          }
          // A dead endpoint hangs until the command timeout kills it.
          return new Promise<boolean>(() => undefined);
        },
        refresh: async () => (connected ? [phone] : []),
        delay: noDelay,
      },
      { connectTimeoutMs: 10, attempts: 3, totalWaitMs: 10_000 },
    );

    expect(result).toBe(phone);
    expect(scans).toBe(1);
    expect(connects).toContain(dead.address);
    expect(connects).toContain(live.address);
  });

  it("does not retry an endpoint that already failed", async () => {
    const dead = endpoint("192.168.0.242:37263");
    let connects = 0;
    let refreshes = 0;
    const phone = wifiPhone();

    const result = await waitForWirelessDevice(
      {
        scan: async () => ({ pairing: [], connect: [dead] }),
        connect: async () => {
          connects += 1;
          return false;
        },
        refresh: async () => {
          refreshes += 1;
          return refreshes >= 3 ? [phone] : [];
        },
        delay: noDelay,
      },
      { attempts: 4, totalWaitMs: 60_000, retryDelayMs: 0, settleDelayMs: 0 },
    );

    expect(result).toBe(phone);
    expect(connects).toBe(1);
  });

  it("stops after the time budget runs out", async () => {
    let clock = 0;
    let refreshes = 0;
    const result = await waitForWirelessDevice(
      {
        scan: async () => ({ pairing: [], connect: [] }),
        connect: async () => false,
        refresh: async () => {
          refreshes += 1;
          return [];
        },
        delay: async (ms) => {
          clock += ms;
        },
        now: () => clock,
      },
      { attempts: 10, totalWaitMs: 1000, settleDelayMs: 100, retryDelayMs: 1000 },
    );

    expect(result).toBeUndefined();
    expect(refreshes).toBe(2);
  });
});

describe("connectWirelessEndpoints", () => {
  it("resolves as soon as one endpoint connects", async () => {
    const tried = new Set<string>();
    const started = Date.now();
    await connectWirelessEndpoints(
      [endpoint("192.168.0.242:37263"), endpoint("192.168.0.244:33649")],
      async (address) => {
        if (address === "192.168.0.244:33649") {
          return true;
        }
        return new Promise<boolean>(() => undefined);
      },
      tried,
      500,
    );

    expect(Date.now() - started).toBeLessThan(200);
    expect([...tried]).toEqual(["192.168.0.242:37263", "192.168.0.244:33649"]);
  });

  it("recognizes only ready or unauthorized Wi-Fi phones", () => {
    expect(isUsableWifiDevice(wifiPhone())).toBe(true);
    expect(isUsableWifiDevice({ ...wifiPhone(), state: "unauthorized" })).toBe(true);
    expect(isUsableWifiDevice({ ...wifiPhone(), state: "offline" })).toBe(false);
    expect(isUsableWifiDevice({ ...wifiPhone(), transport: "usb" })).toBe(false);
    expect(
      isUsableWifiDevice({ ...wifiPhone(), platform: "ios-device", transport: "physical" }),
    ).toBe(false);
  });
});
