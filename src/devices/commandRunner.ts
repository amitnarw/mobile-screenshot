import { spawn } from "node:child_process";
import * as fs from "node:fs";

export class CommandError extends Error {
  readonly exitCode?: number;
  readonly stderr?: string;
  readonly code?: string;

  constructor(message: string, opts: { exitCode?: number; stderr?: string; code?: string } = {}) {
    super(message);
    this.name = "CommandError";
    this.exitCode = opts.exitCode;
    this.stderr = opts.stderr;
    this.code = opts.code;
  }
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface RunningCommandResult extends CommandResult {
  /** True when stop() asked the process to quit. */
  stopped: boolean;
}

export interface RunningCommand {
  /** Stop the process. Safe to call after it has exited. */
  stop(): void;
  /** Resolves when the process closes. Rejects if it could not start. */
  done: Promise<RunningCommandResult>;
}

export interface CommandRunner {
  run(
    file: string,
    args: string[],
    opts?: { timeoutMs?: number; cwd?: string },
  ): Promise<CommandResult>;
  /** Write stdout bytes to a file as they come in. Safe for photos on every system. */
  runToFile(
    file: string,
    args: string[],
    destinationPath: string,
    opts?: { timeoutMs?: number; cwd?: string },
  ): Promise<{ stderr: string; bytesWritten: number }>;
  /** Start a command that keeps running and reports its output as it arrives. */
  start(
    file: string,
    args: string[],
    opts?: {
      cwd?: string;
      onOutput?: (text: string, stream: "stdout" | "stderr") => void;
    },
  ): RunningCommand;
}

const MAX_TEXT_BUFFER = 10 * 1024 * 1024;

export class NodeCommandRunner implements CommandRunner {
  run(
    file: string,
    args: string[],
    opts: { timeoutMs?: number; cwd?: string } = {},
  ): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(file, args, {
        windowsHide: true,
        shell: false,
        cwd: opts.cwd,
      });
      let timedOut = false;
      const timer = startTimeout(child, opts.timeoutMs, () => {
        timedOut = true;
      });
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let size = 0;

      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_TEXT_BUFFER) {
          timer.clear();
          child.kill();
          reject(new CommandError(`Output of '${file}' exceeded 10 MB limit.`));
          return;
        }
        stdoutChunks.push(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
      child.on("error", (err) => {
        timer.clear();
        reject(wrapSpawnError(file, err));
      });
      child.on("close", (code) => {
        timer.clear();
        if (timedOut) {
          reject(
            new CommandError(`'${file} ${args.join(" ")}' timed out after ${opts.timeoutMs} ms.`),
          );
          return;
        }
        resolve({
          stdout: Buffer.concat(stdoutChunks).toString("utf8"),
          stderr: Buffer.concat(stderrChunks).toString("utf8"),
          exitCode: code ?? -1,
        });
      });
    });
  }

  runToFile(
    file: string,
    args: string[],
    destinationPath: string,
    opts: { timeoutMs?: number; cwd?: string } = {},
  ): Promise<{ stderr: string; bytesWritten: number }> {
    return new Promise((resolve, reject) => {
      const child = spawn(file, args, {
        windowsHide: true,
        shell: false,
        cwd: opts.cwd,
      });
      let timedOut = false;
      const timer = startTimeout(child, opts.timeoutMs, () => {
        timedOut = true;
      });
      const out = fs.createWriteStream(destinationPath);
      const stderrChunks: Buffer[] = [];
      let bytesWritten = 0;

      child.stdout.on("data", (chunk: Buffer) => {
        bytesWritten += chunk.length;
      });
      child.stdout.pipe(out);
      child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
      child.on("error", (err) => {
        timer.clear();
        out.destroy();
        reject(wrapSpawnError(file, err));
      });
      out.on("error", (err) => {
        timer.clear();
        child.kill();
        reject(new CommandError(`Could not write screenshot file: ${err.message}`));
      });
      child.on("close", (code) => {
        timer.clear();
        const stderr = Buffer.concat(stderrChunks).toString("utf8");
        out.end(() => {
          if (timedOut) {
            reject(
              new CommandError(`'${file} ${args.join(" ")}' timed out after ${opts.timeoutMs} ms.`),
            );
          } else if (code === 0) {
            resolve({ stderr, bytesWritten });
          } else {
            reject(
              new CommandError(
                `'${file} ${args.join(" ")}' failed with exit code ${code}. ${stderr.trim()}`.trim(),
                { exitCode: code ?? undefined, stderr },
              ),
            );
          }
        });
      });
    });
  }

  start(
    file: string,
    args: string[],
    opts: { cwd?: string; onOutput?: (text: string, stream: "stdout" | "stderr") => void } = {},
  ): RunningCommand {
    const child = spawn(file, args, {
      windowsHide: true,
      shell: false,
      cwd: opts.cwd,
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    let stopped = false;
    let outputSize = 0;
    let settled = false;
    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];

    const done = new Promise<RunningCommandResult>((resolve, reject) => {
      const fail = (err: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        reject(err);
      };
      const collect = (stream: "stdout" | "stderr", text: string) => {
        if (settled) {
          return;
        }
        outputSize += text.length;
        if (outputSize > MAX_TEXT_BUFFER) {
          child.kill();
          fail(new CommandError(`Output of '${file}' exceeded 10 MB limit.`));
          return;
        }
        if (stream === "stdout") {
          stdoutChunks.push(text);
        } else {
          stderrChunks.push(text);
        }
        opts.onOutput?.(text, stream);
      };
      child.stdout.on("data", (text: string) => collect("stdout", text));
      child.stderr.on("data", (text: string) => collect("stderr", text));
      child.on("error", (err) => {
        fail(wrapSpawnError(file, err));
      });
      child.on("close", (code) => {
        if (settled) {
          return;
        }
        settled = true;
        resolve({
          stdout: stdoutChunks.join(""),
          stderr: stderrChunks.join(""),
          exitCode: code ?? -1,
          stopped,
        });
      });
    });

    return {
      stop() {
        if (!stopped) {
          stopped = true;
          child.kill();
        }
      },
      done,
    };
  }
}

function startTimeout(
  child: ReturnType<typeof spawn>,
  timeoutMs: number | undefined,
  onTimeout: () => void,
): { clear: () => void } {
  if (!timeoutMs || timeoutMs <= 0) {
    return { clear: () => undefined };
  }
  const timer = setTimeout(() => {
    onTimeout();
    child.kill();
  }, timeoutMs);
  child.on("close", () => clearTimeout(timer));
  return { clear: () => clearTimeout(timer) };
}

function wrapSpawnError(file: string, err: Error): CommandError {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === "ENOENT") {
    return new CommandError(
      `Could not find '${file}'. Install it and make sure it is on PATH, or set its path in Settings.`,
      { code },
    );
  }
  return new CommandError(`Failed to run '${file}': ${err.message}`, { code });
}
