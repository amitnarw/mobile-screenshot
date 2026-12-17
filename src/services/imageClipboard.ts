import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const COMMAND_TIMEOUT_MS = 15_000;

export class ImageClipboardError extends Error {
  readonly missingTool?: string;

  constructor(message: string, missingTool?: string) {
    super(message);
    this.name = "ImageClipboardError";
    this.missingTool = missingTool;
  }
}

interface RunResult {
  stdout: string;
  stderr: string;
}

interface RunOptions {
  stdin?: Buffer | string;
  timeoutMs?: number;
}

function runCommand(file: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      windowsHide: true,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (fn: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      fn();
    };

    timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new ImageClipboardError("Copying the image took too long.")));
    }, opts.timeoutMs ?? COMMAND_TIMEOUT_MS);

    child.on("error", (err: NodeJS.ErrnoException) => {
      finish(() => {
        if (err.code === "ENOENT") {
          reject(new ImageClipboardError(`Could not find '${file}' on this computer.`, file));
        } else {
          reject(new ImageClipboardError(`Could not start '${file}': ${err.message}`));
        }
      });
    });
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("close", (code) => {
      finish(() => {
        if (code === 0) {
          resolve({
            stdout: Buffer.concat(stdout).toString("utf8"),
            stderr: Buffer.concat(stderr).toString("utf8"),
          });
        } else {
          const errText = Buffer.concat(stderr).toString("utf8").trim();
          reject(
            new ImageClipboardError(
              errText || `'${file}' failed with exit code ${code ?? "unknown"}.`,
            ),
          );
        }
      });
    });

    if (opts.stdin !== undefined) {
      child.stdin.end(opts.stdin);
    } else {
      child.stdin.end();
    }
  });
}

/** Put one image on the clipboard as a bitmap, or several files as a file list. */
export async function copyImageFiles(filePaths: string[]): Promise<void> {
  if (filePaths.length === 0) {
    return;
  }
  const files = filePaths.map((filePath) => path.resolve(filePath));
  if (process.platform === "win32") {
    await copyWindows(files);
    return;
  }
  if (process.platform === "darwin") {
    await copyMac(files);
    return;
  }
  await copyLinux(files);
}

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function runPowerShell(script: string): Promise<RunResult> {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const systemRoot = process.env.SystemRoot;
  const exe = systemRoot
    ? path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    : "powershell.exe";
  return runCommand(exe, ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", encoded]);
}

async function copyWindows(files: string[]): Promise<void> {
  const lines = ["$ErrorActionPreference = 'Stop'", "Add-Type -AssemblyName System.Windows.Forms"];
  if (files.length === 1) {
    lines.push("Add-Type -AssemblyName System.Drawing");
    lines.push(`$image = [System.Drawing.Image]::FromFile(${psQuote(files[0])})`);
    lines.push("try {");
    lines.push("  [System.Windows.Forms.Clipboard]::SetImage($image)");
    lines.push("} finally {");
    lines.push("  $image.Dispose()");
    lines.push("}");
  } else {
    const quoted = files.map(psQuote).join(", ");
    lines.push("$files = New-Object System.Collections.Specialized.StringCollection");
    lines.push(`[void]$files.AddRange([string[]]@(${quoted}))`);
    lines.push("[System.Windows.Forms.Clipboard]::SetFileDropList($files)");
  }
  try {
    await runPowerShell(lines.join("\n"));
  } catch (err) {
    if (err instanceof ImageClipboardError) {
      throw new ImageClipboardError(
        "Could not put the image on the clipboard. Another app may be using the clipboard. Try again in a moment.",
      );
    }
    throw err;
  }
}

function appleScriptQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

async function copyMac(files: string[]): Promise<void> {
  if (files.length === 1) {
    const script = `set the clipboard to (read (POSIX file ${appleScriptQuote(files[0])}) as «class PNGf»)`;
    await runCommand("osascript", ["-e", script]);
    return;
  }
  const script = [
    'ObjC.import("AppKit");',
    "function run(argv) {",
    "  var pasteboard = $.NSPasteboard.generalPasteboard;",
    "  pasteboard.clearContents;",
    "  var urls = argv.map(function (p) { return $.NSURL.fileURLWithPath(p); });",
    "  pasteboard.writeObjects($(urls));",
    "}",
  ].join("\n");
  await runCommand("osascript", ["-l", "JavaScript", "-e", script, ...files]);
}

function uriList(files: string[]): string {
  return `${files.map((filePath) => pathToFileURL(filePath).href).join("\r\n")}\r\n`;
}

async function copyLinux(files: string[]): Promise<void> {
  const tools: Array<"wl-copy" | "xclip"> =
    process.env.WAYLAND_DISPLAY !== undefined ? ["wl-copy", "xclip"] : ["xclip", "wl-copy"];
  const missing: string[] = [];

  for (const tool of tools) {
    try {
      if (tool === "wl-copy") {
        if (files.length === 1) {
          const bytes = await fs.readFile(files[0]);
          await runCommand("wl-copy", ["--type", "image/png"], { stdin: bytes });
        } else {
          await runCommand("wl-copy", ["--type", "text/uri-list"], { stdin: uriList(files) });
        }
      } else if (files.length === 1) {
        const bytes = await fs.readFile(files[0]);
        await runCommand("xclip", ["-selection", "clipboard", "-t", "image/png", "-i"], {
          stdin: bytes,
        });
      } else {
        await runCommand("xclip", ["-selection", "clipboard", "-t", "text/uri-list", "-i"], {
          stdin: uriList(files),
        });
      }
      return;
    } catch (err) {
      if (err instanceof ImageClipboardError && err.missingTool) {
        missing.push(err.missingTool);
        continue;
      }
      if (err instanceof ImageClipboardError) {
        throw new ImageClipboardError(`Could not copy the image to the clipboard. ${err.message}`);
      }
      throw err;
    }
  }

  if (missing.length > 0) {
    throw new ImageClipboardError(
      "Copying images on Linux needs wl-clipboard (for Wayland) or xclip (for X11). Install one of them and try again.",
    );
  }
}
