import { describe, expect, it } from "vitest";
import {
  isValidAdbSerial,
  isValidIosDeviceId,
  parseAdbDevices,
  parseDevicectlDevices,
  parseSimctlBooted,
  sanitizeFileComponent,
} from "../../devices/parsers";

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
