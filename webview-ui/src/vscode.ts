import type { WebviewToHostMessage } from "./types";

interface VsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
  }
}

const fallbackApi: VsCodeApi = {
  postMessage(message) {
    // Browser dev server fallback (no extension host attached).
    console.info("[webview-ui dev] postMessage", message);
  },
  getState: () => undefined,
  setState: () => undefined,
};

export const vscodeApi: VsCodeApi =
  typeof window !== "undefined" && typeof window.acquireVsCodeApi === "function"
    ? window.acquireVsCodeApi()
    : fallbackApi;

export function post(message: WebviewToHostMessage): void {
  vscodeApi.postMessage(message);
}
