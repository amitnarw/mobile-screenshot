import { describe, expect, it } from "vitest";
import { buildGuideHtml } from "../../views/guideHtml";

describe("buildGuideHtml", () => {
  const html = buildGuideHtml({ cspSource: "vscode-webview:" });

  it("covers the main steps in plain words", () => {
    expect(html).toContain("Connect a phone. Take a picture. Find it here.");
    expect(html).toContain("Connect your phone");
    expect(html).toContain("Always allow on this network");
    expect(html).toContain("Connect over Wi-Fi");
    expect(html).toContain("Pair device with QR code");
    expect(html).toContain("Build number");
    expect(html).toContain("No terminal commands needed");
    expect(html).toContain("Pick your photos");
    expect(html).toContain("Copy images");
    expect(html).toContain("If something is off");
    expect(html).toContain('href="https://amitnarwal.com"');
  });

  it("draws the four inline illustrations without external images", () => {
    expect(html.match(/<svg class="plate"/g)).toHaveLength(4);
    expect(html).not.toContain("<img");
    expect(html).toContain("art-cable-title");
    expect(html).toContain("art-wifi-title");
    expect(html).toContain("art-shot-title");
    expect(html).toContain("art-pick-title");
  });

  it("has no scripts and keeps the webview source in its policy", () => {
    expect(html).not.toContain("<script");
    expect(html).toContain("style-src vscode-webview: 'unsafe-inline'");
  });
});
