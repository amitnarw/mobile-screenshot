import { describe, expect, it } from "vitest";
import {
  androidTransport,
  dedupeDevicesByPhysicalSerial,
  deviceDisplayName,
  isValidAdbSerial,
  isValidIosDeviceId,
  parseAdbDevices,
  parseDevicectlDevices,
  parseSimctlBooted,
  sanitizeFileComponent,
} from "../../devices/parsers";
import type { DeviceInfo } from "../../devices/types";

describe("parseAdbDevices", () => {
  it("parses devices -l output including states and models", () => {
    const out = [
      "List of devices attached",
      "R58M123ABC device usb:1-2 product:panther model:Pixel_8 device:panther transport_id:1",
      "emulator-5554 device product:sdk_gphone model:sdk_gphone64_arm64 device:emu64a",
      "192.168.1.5:5555 unauthorized",
      "",
    ].join("\n");
    const devices = parseAdbDevices(out);
    expect(devices).toHaveLength(3);
    expect(devices[0]).toMatchObject({
      id: "R58M123ABC",
      state: "device",
      name: "Pixel 8",
    });
    expect(devices[1].state).toBe("device");
    expect(devices[2]).toMatchObject({
      id: "192.168.1.5:5555",
      state: "unauthorized",
    });
  });

  it("returns empty for no devices", () => {
    expect(parseAdbDevices("List of devices attached\n")).toEqual([]);
  });

  it("classifies transports from the serial", () => {
    expect(androidTransport("R58M123ABC")).toBe("usb");
    expect(androidTransport("192.168.0.244:35675")).toBe("wifi");
    expect(androidTransport("adb-0001535._adb-tls-connect._tcp")).toBe("wifi");
    expect(androidTransport("emulator-5554")).toBe("emulator");
  });
});

describe("dedupeDevicesByPhysicalSerial", () => {
  const make = (over: Partial<DeviceInfo>): DeviceInfo => ({
    id: "x",
    name: "A024",
    platform: "android",
    state: "device",
    ...over,
  });

  it("collapses one phone seen over Wi-Fi IP and mDNS, preferring USB/IP order", () => {
    const wifiIp = make({
      id: "192.168.0.244:35675",
      transport: "wifi",
      physicalSerial: "R58M123",
    });
    const mdns = make({
      id: "adb-R58M123._adb-tls-connect._tcp",
      transport: "wifi",
      physicalSerial: "R58M123",
    });
    const usb = make({ id: "R58M123", transport: "usb", physicalSerial: "R58M123" });
    const other = make({ id: "emulator-5554", transport: "emulator", name: "Emu" });

    expect(dedupeDevicesByPhysicalSerial([wifiIp, mdns, other])).toEqual([wifiIp, other]);
    expect(dedupeDevicesByPhysicalSerial([mdns, usb, other])).toEqual([usb, other]);
  });

  it("keeps distinct devices untouched", () => {
    const list = [make({ id: "a" }), make({ id: "b" })];
    expect(dedupeDevicesByPhysicalSerial(list)).toEqual(list);
  });
});

describe("deviceDisplayName", () => {
  it("labels emulators with the model in brackets and leaves phones alone", () => {
    const base: DeviceInfo = {
      id: "emulator-5554",
      name: "sdk gphone64 x86 64",
      platform: "android",
      state: "device",
      transport: "emulator",
      model: "sdk gphone64 x86 64",
    };
    expect(deviceDisplayName(base)).toBe("Emulator (sdk gphone64 x86 64)");
    expect(deviceDisplayName({ ...base, name: "A024", transport: "wifi", model: undefined })).toBe(
      "A024",
    );
  });
});

describe("parseSimctlBooted", () => {
  it("keeps only Booted simulators", () => {
    const json = JSON.stringify({
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-26-0": [
          {
            udid: "11111111-2222-3333-4444-555555555555",
            name: "iPhone 17",
            state: "Booted",
          },
          {
            udid: "99999999-8888-7777-6666-555555555555",
            name: "iPad Pro",
            state: "Shutdown",
          },
        ],
      },
    });
    const devices = parseSimctlBooted(json);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      id: "11111111-2222-3333-4444-555555555555",
      name: "iPhone 17",
      platform: "ios-simulator",
    });
  });

  it("returns empty on invalid JSON", () => {
    expect(parseSimctlBooted("not json")).toEqual([]);
  });
});

describe("parseDevicectlDevices", () => {
  it("finds physical devices in nested devicectl JSON", () => {
    const json = JSON.stringify({
      result: {
        devices: [
          {
            identifier: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
            deviceProperties: { name: "Jane's iPhone", osVersionNumber: "26.1" },
            hardwareProperties: { productType: "iPhone18,2" },
            connectionProperties: { tunnelState: "connected" },
          },
        ],
      },
    });
    const devices = parseDevicectlDevices(json);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      id: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
      name: "Jane's iPhone",
      platform: "ios-device",
      model: "iPhone18,2",
    });
  });

  it("returns empty for empty/invalid input", () => {
    expect(parseDevicectlDevices("")).toEqual([]);
    expect(parseDevicectlDevices("{oops")).toEqual([]);
  });
});

describe("sanitize + validation helpers", () => {
  it("sanitizes file components", () => {
    expect(sanitizeFileComponent("Pixel 8 / Pro?")).toBe("Pixel-8-Pro");
    expect(sanitizeFileComponent("///")).toBe("device");
  });

  it("validates adb serials and iOS ids", () => {
    expect(isValidAdbSerial("emulator-5554")).toBe(true);
    expect(isValidAdbSerial("192.168.1.5:5555")).toBe(true);
    expect(isValidAdbSerial("a; rm -rf /")).toBe(false);
    expect(isValidIosDeviceId("AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE")).toBe(true);
    expect(isValidIosDeviceId("x y")).toBe(false);
  });
});
