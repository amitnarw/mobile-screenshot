import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import type {
  CommandResult,
  CommandRunner,
  RunningCommand,
  RunningCommandResult,
} from "../../devices/commandRunner";
import type { ProviderSettings } from "../../devices/types";
import {
  AndroidWireless,
  isValidWirelessAddress,
  pairFailureMessage,
  parseAdbVersion,
  parseMdnsServices,
  parseTerminalQr,
  type QrPairingCode,
  qrFailureMessage,
  qrGridToPath,
  splitWirelessEndpoints,
  stripAnsi,
  supportsQrPairing,
} from "../../devices/wireless";

const settings = (): ProviderSettings => ({
  adbPath: "adb",
  commandTimeoutMs: 5000,
  useDevicectlForIosDevices: true,
});

interface Call {
  args: string[];
  timeoutMs?: number;
}

function fakeRunner(
  handler: (args: string[]) => Partial<CommandResult>,
  startHandler?: (
    args: string[],
    emit: (text: string, stream?: "stdout" | "stderr") => void,
  ) => RunningCommand,
): {
  runner: CommandRunner;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner: CommandRunner = {
    async run(_file, args, opts) {
      calls.push({ args, timeoutMs: opts?.timeoutMs });
      const res = handler(args);
      return { stdout: res.stdout ?? "", stderr: res.stderr ?? "", exitCode: res.exitCode ?? 0 };
    },
    async runToFile() {
      return { stderr: "", bytesWritten: 0 };
    },
    start(_file, args, opts) {
      calls.push({ args });
      if (!startHandler) {
        return {
          stop() {},
          done: Promise.resolve({ stdout: "", stderr: "", exitCode: 1, stopped: false }),
        };
      }
      return startHandler(args, (text, stream = "stdout") => opts?.onOutput?.(text, stream));
    },
  };
  return { runner, calls };
}

const QR_OUTPUT = fs.readFileSync(
  path.resolve(process.cwd(), "src/test/fixtures/adb-pair-qr.txt"),
  "utf8",
);

const MDNS_OUTPUT = [
  "List of discovered mdns services",
  "adb-000153573001131-fHksa7\t_adb-tls-connect._tcp\t192.168.0.244:35573",
  "adb-000153573001131-fHksa7\t_adb-tls-pairing._tcp\t192.168.0.244:37263",
  "some-other-service\t_http._tcp\t192.168.0.50:80",
  "",
].join("\n");

describe("parseMdnsServices", () => {
  it("finds pairing and connect endpoints and ignores other services", () => {
    const parsed = parseMdnsServices(MDNS_OUTPUT);
    expect(parsed).toEqual([
      {
        name: "adb-000153573001131-fHksa7",
        kind: "connect",
        address: "192.168.0.244:35573",
      },
      {
        name: "adb-000153573001131-fHksa7",
        kind: "pairing",
        address: "192.168.0.244:37263",
      },
    ]);
    expect(splitWirelessEndpoints(parsed)).toMatchObject({
      pairing: [{ address: "192.168.0.244:37263" }],
      connect: [{ address: "192.168.0.244:35573" }],
    });
  });

  it("validates wireless addresses", () => {
    expect(isValidWirelessAddress("192.168.1.5:5555")).toBe(true);
    expect(isValidWirelessAddress("[fe80::1]:37000")).toBe(true);
    expect(isValidWirelessAddress("192.168.1.5")).toBe(false);
    expect(isValidWirelessAddress("192.168.1.5:99999")).toBe(false);
    expect(isValidWirelessAddress("bad host:1234")).toBe(false);
  });
});

describe("AndroidWireless", () => {
  it("pairs with the discovered pairing endpoint, not the connect one", async () => {
    const { runner, calls } = fakeRunner((args) => {
      if (args[0] === "mdns") {
        return { stdout: MDNS_OUTPUT };
      }
      if (args[0] === "pair") {
        return { stdout: "Successfully paired to 192.168.0.244:37263 [guid=abc]" };
      }
      return {};
    });
    const wireless = new AndroidWireless(runner, settings);
    const result = await wireless.pair("123456");
    expect(result.ok).toBe(true);
    expect(calls.some((c) => c.args.join(" ") === "pair 192.168.0.244:37263 123456")).toBe(true);
  });

  it("restarts the adb server and retries when the pairing client will not start", async () => {
    let pairAttempts = 0;
    const { runner, calls } = fakeRunner((args) => {
      if (args[0] === "pair") {
        pairAttempts++;
        if (pairAttempts === 1) {
          return { stderr: "Failed: Unable to start pairing client." };
        }
        return { stdout: "Successfully paired to 192.168.1.9:41000" };
      }
      return {};
    });
    const wireless = new AndroidWireless(runner, settings);
    const result = await wireless.pair("654321", "192.168.1.9:41000");
    expect(result.ok).toBe(true);
    expect(pairAttempts).toBe(2);
    expect(calls.map((c) => c.args[0])).toEqual(["pair", "kill-server", "start-server", "pair"]);
  });

  it("explains no pairing dialog, bad addresses, and wrong codes", async () => {
    const empty = new AndroidWireless(
      fakeRunner((args) => ({
        stdout: args[0] === "mdns" ? "List of discovered mdns services" : "",
      })).runner,
      settings,
    );
    const noService = await empty.pair("123456");
    expect(noService).toMatchObject({ ok: false, reason: "no-service" });
    if (!noService.ok) {
      expect(pairFailureMessage(noService)).toContain("Pair device with pairing code");
    }

    const { runner, calls } = fakeRunner(() => ({}));
    const invalid = await new AndroidWireless(runner, settings).pair("123456", "not-an-address");
    expect(invalid).toMatchObject({ ok: false, reason: "bad-address" });
    expect(calls).toHaveLength(0);

    const wrongCode = new AndroidWireless(
      fakeRunner(() => ({ stderr: "Failed: Wrong password or connection was dropped." })).runner,
      settings,
    );
    const failed = await wrongCode.pair("000000", "192.168.1.9:41000");
    expect(failed).toMatchObject({ ok: false, reason: "failed" });
    if (!failed.ok) {
      expect(pairFailureMessage(failed)).toContain("wrong or expired");
    }
  });

  it("reports whether connect worked", async () => {
    const { runner: goodRunner, calls } = fakeRunner(() => ({
      stdout: "connected to 192.168.0.244:35573",
    }));
    const good = new AndroidWireless(goodRunner, settings);
    expect(await good.connect("192.168.0.244:35573", 2500)).toBe(true);
    expect(calls[0]?.timeoutMs).toBe(2500);

    const bad = new AndroidWireless(
      fakeRunner(() => ({ stderr: "failed to connect to 192.168.0.244:35573" })).runner,
      settings,
    );
    expect(await bad.connect("192.168.0.244:35573")).toBe(false);
  });
});

describe("QR pairing", () => {
  it("enables QR pairing only on Platform-Tools 37.0.3 and newer", () => {
    expect(parseAdbVersion("Android Debug Bridge version 1.0.41\nVersion 37.0.3-16887417")).toEqual(
      [37, 0, 3],
    );
    expect(supportsQrPairing("Android Debug Bridge version 1.0.41\nVersion 37.0.2-1")).toBe(false);
    expect(supportsQrPairing("Android Debug Bridge version 1.0.41\nVersion 37.0.3-16887417")).toBe(
      true,
    );
    expect(supportsQrPairing("Android Debug Bridge version 1.0.41\nVersion 38.1.0-1")).toBe(true);
    expect(supportsQrPairing("no version here")).toBe(false);
  });

  it("caches the adb version check", async () => {
    const { runner, calls } = fakeRunner((args) =>
      args[0] === "version"
        ? {
            stdout:
              "Android Debug Bridge version 1.0.41\nVersion 37.0.3-16887417\nInstalled as adb",
          }
        : {},
    );
    const wireless = new AndroidWireless(runner, settings);
    expect(await wireless.supportsQrPairing()).toBe(true);
    expect(await wireless.supportsQrPairing()).toBe(true);
    expect(calls.map((c) => c.args[0])).toEqual(["version"]);
  });

  it("reads the QR grid and its quiet zone from adb terminal output", () => {
    expect(stripAnsi(QR_OUTPUT)).not.toContain("\u001b");
    const grid = parseTerminalQr(QR_OUTPUT);
    expect(grid).toBeDefined();
    if (!grid) {
      return;
    }
    expect(grid.size).toBeGreaterThanOrEqual(21);
    expect(grid.modules).toHaveLength(grid.size);
    expect(grid.modules.every((row) => row.length === grid.size)).toBe(true);

    // The top-left finder pattern starts after the 4-module light quiet zone.
    for (let x = 4; x <= 10; x++) {
      expect(grid.modules[4]?.[x]).toBe(true);
    }
    expect(grid.modules[5]?.[4]).toBe(true);
    expect(grid.modules[5]?.[5]).toBe(false);
    expect(grid.modules[0]?.every((dark) => !dark)).toBe(true);
    expect(grid.modules.every((row) => row.slice(0, 4).every((dark) => !dark))).toBe(true);

    const svgPath = qrGridToPath(grid);
    expect(svgPath.startsWith("M")).toBe(true);
    expect(svgPath.length).toBeGreaterThan(100);
  });

  it("streams the QR while adb is still waiting, then reports success", async () => {
    let finish!: (result: RunningCommandResult) => void;
    let emitOutput!: (text: string) => void;
    const { runner, calls } = fakeRunner(
      () => ({}),
      (_args, emit) => {
        emitOutput = emit;
        const done = new Promise<RunningCommandResult>((resolve) => {
          finish = resolve;
        });
        return {
          stop() {
            finish({ stdout: "", stderr: "", exitCode: -1, stopped: true });
          },
          done,
        };
      },
    );
    const wireless = new AndroidWireless(runner, settings);
    const codes: QrPairingCode[] = [];
    const session = wireless.startQrPairing((code) => codes.push(code));
    expect(calls[0]?.args).toEqual(["pair", "--qr"]);

    // Split at an arbitrary byte point to make sure partial chunks work.
    const split = Math.floor(QR_OUTPUT.length / 2);
    emitOutput(QR_OUTPUT.slice(0, split));
    expect(codes).toHaveLength(0);
    emitOutput(QR_OUTPUT.slice(split));
    expect(codes).toHaveLength(1);
    expect(codes[0]?.size).toBeGreaterThanOrEqual(21);

    finish({
      stdout: "Successfully paired to 192.168.0.244:37263 [guid=abc]",
      stderr: "",
      exitCode: 0,
      stopped: false,
    });
    const result = await session.done;
    expect(result.ok).toBe(true);
  });

  it("stops cleanly, reports expired QR codes, and maps errors to plain words", async () => {
    let finish!: (result: RunningCommandResult) => void;
    const { runner } = fakeRunner(
      () => ({}),
      () => {
        const done = new Promise<RunningCommandResult>((resolve) => {
          finish = resolve;
        });
        return {
          stop() {
            finish({ stdout: "", stderr: "", exitCode: -1, stopped: true });
          },
          done,
        };
      },
    );
    const wireless = new AndroidWireless(runner, settings);
    const session = wireless.startQrPairing(() => undefined);
    session.stop();
    const cancelled = await session.done;
    expect(cancelled).toMatchObject({ ok: false, reason: "cancelled" });

    const failed = new AndroidWireless(
      fakeRunner(
        () => ({}),
        () => ({
          stop() {},
          done: Promise.resolve({
            stdout: "",
            stderr: "Timed out waiting for QR code scan",
            exitCode: 1,
            stopped: false,
          }),
        }),
      ).runner,
      settings,
    );
    const expired = await failed.startQrPairing(() => undefined).done;
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.message).toContain("expired");
    }

    expect(qrFailureMessage("error: failed to encode QR payload")).toContain("could not make");
    expect(qrFailureMessage("usage: adb pair [--qr | HOST[:PORT] [PAIRING_CODE]]")).toContain(
      "37.0.3",
    );
    expect(qrFailureMessage("Failed: Unable to start pairing client.")).toContain(
      "pairing service did not start",
    );
    expect(qrFailureMessage("'adb' ENOENT")).toContain("not found");
  });
});
