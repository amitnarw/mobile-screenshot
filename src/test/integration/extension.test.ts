import * as assert from "node:assert";
import * as vscode from "vscode";

suite("Mobile Screenshot extension", () => {
  test("extension is present and activates with its commands", async () => {
    const extension = vscode.extensions.getExtension("mobile-screenshot.mobile-screenshot");
    assert.ok(extension, "extension should be installed in the test host");
    await extension.activate();

    const commands = await vscode.commands.getCommands(true);
    for (const id of [
      "mobileScreenshot.refreshDevices",
      "mobileScreenshot.captureScreenshot",
      "mobileScreenshot.showGalleryPanel",
      "mobileScreenshot.openOutputFolder",
    ]) {
      assert.ok(commands.includes(id), `command ${id} should be registered`);
    }
  });
});
