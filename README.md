# Mobile Screenshot for VS Code

Take a screenshot from a connected phone. The photo is saved in your
workspace folder, and you can look at it right inside VS Code.

## What it does

- One screen in the sidebar. It shows your connected phone, a big
  Take screenshot button, and your photos below.
- It checks for phones by itself every few seconds. Plug a phone in
  and it shows up. You do not need a refresh button.
- Only one phone connected? It is picked for you. More than one?
  A short list lets you pick.
- Click a photo to see it big. Buttons under the photo let you open
  it in your computer photo app, copy its path, show it in the file
  explorer, or delete it. Clicking the big photo also opens it.
- Android phones work on Windows, Mac, and Linux. iPhones need a Mac.

## What you need

| Phone | What you need |
| --- | --- |
| Android, any computer | The Android platform tools (the adb program) installed. USB debugging turned on, phone unlocked. |
| iPhone simulator | A Mac with Xcode, and a simulator that is turned on. |
| Real iPhone | A Mac with Xcode 26.6 or newer, Developer Mode on, phone unlocked and trusted. |

iPhone tools only exist on a Mac. On Windows or Linux the extension
still works for Android, and it just says iPhone capture is off.

One thing to know: some apps block screenshots, like banking apps.
Those photos come out black. That is a rule of the phone system,
not a bug in this extension. A locked phone screen can do the same.

## How to use it

1. Open the Mobile Screenshot icon in the left bar of VS Code.
2. Plug in your phone with a USB cable. If it asks on the phone,
   tap Allow.
3. The phone name shows up at the top. Press Take screenshot.
4. The photo is saved in the screenshots folder and shows up below
   the button. Click it to see it big.

If no phone shows up, the screen lists three steps to try. Screenshots
that other tools drop into the folder also show up on their own.

## Settings

Most people never need to change these.

- `mobileScreenshot.outputFolder` sets where photos are saved.
  The default is `screenshots` inside your workspace folder.
- `mobileScreenshot.filenamePattern` sets how files are named.
  You can use `{platform}`, `{device}`, `{date}`, `{time}`, and
  `{timestamp}`. The name must end in `.png`.

These three are for fixing unusual setups:

- `mobileScreenshot.adbPath` is the location of the adb program.
  Leave it as `adb` unless your setup needs a different path.
- `mobileScreenshot.commandTimeoutSeconds` is how long to wait
  for one phone command. The default is 20 seconds.
- `mobileScreenshot.useDevicectlForIosDevices` turns real iPhone
  support on or off. It is on by default.

## For developers

The code is TypeScript for the extension and React for the screen
inside VS Code. Vitest runs the unit tests, and Biome checks style.

```bash
npm install
npm --prefix webview-ui install --ignore-workspaces
npm run build        # check types, build the extension, build the screen
npm test             # unit tests
npm run lint         # style check
npm run test:integration   # needs a VS Code download, takes a while
npm run package      # makes mobile-screenshot-0.1.0.vsix
```

Press F5 in VS Code to try the extension in a test window. The unit
tests use saved sample output from the phone tools, so they run
with no phone connected.

## Where things live

```
src/extension.ts              main setup: commands, view, folder watcher, settings
src/devices/                  phone providers, the process runner, output parsers
src/services/                 saving photos, file names, PNG checks
src/views/                    the sidebar screen host and the big photo panel
webview-ui/                   the React screen used in the sidebar and the panel
```
