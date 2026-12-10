import * as assert from "node:assert";
import * as vscode from "vscode";

suite("Mobile Screenshot extension", () => {
  test("extension is present and activates with its commands", async () => {
    const extension = vscode.extensions.getExtension(
      "f7c16670-9af1-6962-bfb3-a3caa10f32dc.mobile-screenshot",
    );
    assert.ok(extension, "extension should be installed in the test host");
    await extension.activate();

    const commands = await vscode.commands.getCommands(true);
    for (const id of [
      "mobileScreenshot.refreshDevices",
      "mobileScreenshot.captureScreenshot",
      "mobileScreenshot.openOutputFolder",
    ]) {
      assert.ok(commands.includes(id), `command ${id} should be registered`);
    }
  });
});
