# Mobile Screenshot for VS Code

Capture screenshots from connected Android and iOS devices, pull the PNGs
into your workspace, and preview them inside VS Code — in the sidebar
gallery and in a large preview panel.

## Features

- **Device list (sidebar)** — native TreeView of connected devices with
  platform, id, and state (`device`, `unauthorized`, `offline`, …).
  Refresh manually or via the Command Palette.
- **Manual capture** — click the camera action on a device, use the
  Capture button / device picker in the gallery, or run
  `Mobile Screenshot: Capture Screenshot`.
- **Pull to workspace** — Android captures stream over
  `adb exec-out screencap -p` (binary-safe); the PNG is saved into
  `<workspace>/screenshots/` (configurable) with a timestamped name.
- **Sidebar gallery + preview panel** — thumbnails beside the device
  list; click one for a large preview with metadata and actions
  (open in editor, reveal in Explorer/Finder, copy path, delete).
- **Both platforms** — Android via ADB everywhere; iOS via `simctl`
  (Simulator) and `devicectl` (physical devices) on macOS.

## Requirements

| Platform | Requirement |
| --- | --- |
| Android (any OS) | Android SDK Platform-Tools (`adb`) installed; USB or wireless debugging enabled; device unlocked and debugging authorized |
| iOS Simulator | **macOS** with Xcode — booted simulator |
| iOS physical device | **macOS** with Xcode 26.6+ — paired/trusted device, Developer Mode on, device unlocked |

> iOS capture tools (`xcrun simctl` / `xcrun devicectl`) only exist on
> macOS. On Windows/Linux the extension still lists Android devices and
> shows an explanatory note for iOS instead of failing.

Notes: apps using `FLAG_SECURE` (banking/streaming apps) and locked
screens produce a black image or an error — this is an Android/iOS
platform restriction, not an extension bug.

## Usage

1. Connect a device (USB or wireless debugging).
2. Open the **Mobile Screenshots** activity-bar view.
3. Press **Refresh** if your device is not listed.
4. Press **Capture** (or the camera icon on a device row).
5. The PNG is saved to your screenshots folder, appears in the sidebar
   gallery, and a notification offers to open the large preview.

Screenshots dropped into the output folder by other tools are picked up
automatically.

## Settings

- `mobileScreenshot.adbPath` — path to `adb` (default `adb` from PATH).
- `mobileScreenshot.outputFolder` — where PNGs are saved
  (default `screenshots`, relative to the workspace root).
- `mobileScreenshot.filenamePattern` — file name template with
  `{platform}`, `{device}`, `{date}`, `{time}`, `{timestamp}` tokens.
- `mobileScreenshot.commandTimeoutSeconds` — per-command timeout.
- `mobileScreenshot.useDevicectlForIosDevices` — include physical iOS
  devices via `devicectl` (default on).

## Development

Stack: TypeScript 7 (extension host, bundled with esbuild), React 19 +
Vite 8 (webview UI), Vitest (unit), `@vscode/test-cli` (integration),
Biome (lint/format).

```bash
npm install
npm --prefix webview-ui install --ignore-workspaces
npm run build        # type-check + host bundle + webview bundle
npm test             # unit tests (Vitest)
npm run lint         # Biome check
```

Press **F5** to launch an Extension Development Host, or package a
sideloadable VSIX with:

```bash
npm run package      # produces mobile-screenshot-0.1.0.vsix
```

### Integration tests

```bash
npm run test:integration   # downloads VS Code via @vscode/test-electron
```

Unit tests cover the `adb` / `simctl` / `devicectl` output parsers and
the screenshot file-naming/PNG helpers, using recorded fixtures — no
device hardware is needed for CI.

## Layout

```
src/extension.ts              wiring: commands, views, watcher, settings
src/devices/                  providers (Android ADB, iOS simctl/devicectl),
                              process runner, pure output parsers
src/services/                 capture/pull-to-workspace service, PNG/filename helpers
src/views/                    devices TreeView, sidebar WebviewView, preview panel
webview-ui/                   React 19 + Vite 8 app (sidebar + panel)
```
