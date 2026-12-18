# Changelog

Plain notes on what changed in each release.

## Unreleased

- Connect an Android phone over Wi-Fi with a QR code when Android
  SDK Platform-Tools 37.0.3 or newer is installed. Older tools still
  use the 6-digit pairing code.
- The Wi-Fi panel now has a short First time on Android? block that
  explains Developer options and Wireless debugging. The guide and
  README cover the same steps.
- Pick several photos with the tick boxes and copy or delete them
  together. Copy images puts one picture on your clipboard, or the
  files when you pick more than one.
- Added a How to Use guide. Open it from the sidebar title bar, the
  link at the bottom of the sidebar, or the command palette.
- The phone and Take screenshot area now sits in its own panel, and
  the Screenshots heading is plain text.
- Removed the iPhone note from the sidebar on Windows and Linux.

## 0.1.1

- Lowered the minimum VS Code version so the extension works in
  Antigravity IDE and other VS Code forks.

## 0.1.0

First release.

- Take a screenshot from a connected Android phone by cable or
  Wi-Fi, or from an iPhone or iPhone simulator on a Mac.
- One sidebar screen: phone picker, big capture button, and your
  photos in a grid that adapts to the sidebar width.
- Phone picker list with a Refresh devices row for a fresh check.
- Each photo card opens the full photo, copies its path, shows it
  in the folder, or deletes it after a confirmation popup.
- Photos are saved as PNG files in the screenshots folder of your
  workspace.
