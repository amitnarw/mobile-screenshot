# Mobile Screenshot

Take a screenshot from a connected phone and see it right in VS Code.
The photo is saved in your workspace folder.

![Sidebar with a connected phone and screenshot cards](docs/sidebar.png)

## Features

- One screen in the sidebar: your phone at the top, a big Take
  screenshot button, and your photos below.
- It checks for phones by itself every few seconds. Plug a phone in
  and it shows up on its own.
- Pair an Android phone over Wi-Fi right in the sidebar: open
  Wireless debugging on the phone, tap Pair device with QR code,
  press Connect over Wi-Fi, and scan the QR code. On older Android
  platform tools, tap Pair device with pairing code and type the
  6-digit code on the Pairing code tab instead. The extension finds
  the phone and connects it for you. No terminal commands needed.
- More than one phone connected? Tap the phone card to pick another
  one. The list has a Refresh devices row that checks again right
  away.
- Click a photo and it opens in your computer photo app. Every photo
  card also has icon buttons to open it, copy its path, show it in
  the folder, or delete it. Hover an icon to see its name. Delete
  always asks you to confirm first.
- Tick the box on one or more photos to pick them. A bar slides in
  above the photos with Copy, Delete, and Clear. Select all sits next
  to the Screenshots heading. Copy puts one image on your clipboard as
  a picture, or several photos as files.
- Open How to Use from the sidebar title bar, the link at the bottom
  of the sidebar, or the command palette for a short guide inside
  VS Code.
- The sidebar footer also links to [amitnarwal.com](https://amitnarwal.com),
  and the How to Use guide has the same link at the bottom.
- Screenshot cards keep a comfortable width when you drag the sidebar
  wider. When there is room for another card, they wrap into a new
  column instead of shrinking.
- Photos that other tools drop into the screenshots folder show up
  too, with no restart.
- Android phones work on Windows, Mac, and Linux. iPhone capture
  needs a Mac.

![Phone picker list with the Refresh devices row](docs/dropdown.png)

## Requirements

| You need | For what |
| --- | --- |
| VS Code 1.90 or newer | Running the extension, including VS Code forks such as Antigravity IDE |
| Android phone | The [Android platform tools](https://developer.android.com/tools/releases/platform-tools) installed on your computer, USB debugging or wireless debugging turned on in the phone developer options, phone unlocked. QR pairing needs platform tools 37.0.3 or newer; older versions can use the 6-digit pairing code |
| iPhone simulator | A Mac with Xcode, and a simulator that is turned on |
| Real iPhone | A Mac with Xcode 26.6 or newer, Developer Mode on, phone unlocked and trusted |

iPhone tools only exist on a Mac. On Windows or Linux the extension
still works for Android.

## Getting started

1. Set up the phone. On Android, open Settings > About phone and
   tap Build number 7 times. On Samsung it is under Software
   information. Open Developer options, then turn on USB debugging
   for a cable or Wireless debugging for Wi-Fi. On iPhone, turn on
   Developer Mode.
2. Connect the phone. With a cable, plug it in and tap Allow. For
   Android Wi-Fi, press Connect over Wi-Fi in the sidebar and scan
   the QR code from Pair device with QR code. On older Android
   platform tools, tap Pair device with pairing code and type the
   6-digit code on the Pairing code tab. Tap Allow or Trust on the
   phone if it asks.
3. Open the Mobile Screenshot icon in the left bar of VS Code.
4. Wait for the phone name to show at the top, then press
   Take screenshot.

## How to use

- **Pick a phone.** With one phone connected it is picked for you.
  With more than one, tap the phone card and pick from the list.
  Tap Refresh devices in the list any time you want a fresh check.
- **Take a screenshot.** Press the big button. The photo is saved
  in the screenshots folder, shows up below the button, and the
  button is ready for the next shot right away.
- **Open a photo.** Click the photo itself, or use the open icon on
  its card. It opens in your computer photo app at full size.
- **Copy path, Folder, Delete.** The other icons on each card copy
  the file path, show the file in your file explorer, or delete the
  photo after a confirmation popup.
- **Pick several photos.** Tick the box in the top-left corner of
  each photo you want. A bar slides in above the photos with Copy,
  Delete, and Clear. Select all sits next to the Screenshots heading.
  Copy puts one photo on your clipboard as a picture; with more than
  one it puts the files on your clipboard, so a paste attaches or
  copies all of them.
- **Open the guide.** Click the book icon by the sidebar title, use
  the How to use this extension link at the bottom of the sidebar, or
  run Mobile Screenshot: How to Use from the command palette. The
  footer and guide also link to [amitnarwal.com](https://amitnarwal.com).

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

## Troubleshooting

**The phone does not show up.** Make sure the phone is unlocked and
tap Allow or Trust on the phone if it asks. For a cable connection,
try another cable or USB port. For wireless debugging, press Connect
over Wi-Fi in the sidebar and scan a fresh QR code from Pair device
with QR code. On older Android platform tools, open Pair device with
pairing code, use the Pairing code tab, and enter the fresh 6-digit
code. Guest and office Wi-Fi often blocks phone discovery. Then tap
Refresh devices in the phone list, or Check again if no phone is
listed at all. If the extension cannot find adb, install the Android
platform tools and set `mobileScreenshot.adbPath` to the full path of
the adb program.

**The photo comes out black.** Some apps block screenshots, like
banking apps. That is a rule of the phone system, not a bug in this
extension. A locked phone screen can do the same thing. Unlock the
phone and take the screenshot again.

**The photo is not in the list.** Check the `outputFolder` setting.
Photos saved in that folder show up on their own.

**iPhone capture is off on this computer.** That note is normal on
Windows and Linux. iPhone screenshots need a Mac. Android still
works on any computer.

## Privacy

Your photos stay on your computer. The extension does not upload
anything, has no account, and does not track you. Files go only to
the screenshots folder in your workspace.

## For developers

The code is TypeScript for the extension and React for the screen
inside VS Code. Vitest runs the unit tests, and Biome checks style.

```bash
npm install
npm --prefix webview-ui install --ignore-workspaces
npm run build        # check types, build the extension, build the screen
npm test             # unit tests
npm run lint         # style check
npm run test:integration   # downloads VS Code, takes a while
npm run package      # makes the .vsix file for the marketplace
```

Press F5 in VS Code to try the extension in a test window. The unit
tests use saved sample output from the phone tools, so they run
with no phone connected.

## About the author

More of my work: [amitnarwal.com](https://amitnarwal.com)

## License

MIT. See the [LICENSE](LICENSE) file in this repo.
