import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";

/**
 * Load the Vite built webview page, point its files at webview URIs,
 * and add a content security policy with a nonce.
 */
export async function buildWebviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
): Promise<string> {
  const indexPath = path.join(extensionUri.fsPath, "media", "webview", "index.html");
  let html: string;
  try {
    html = await fs.readFile(indexPath, "utf8");
  } catch {
    return [
      "<!DOCTYPE html><html><body style='font-family:var(--vscode-font-family);padding:1rem'>",
      "<p>The screen for this extension is not built yet.</p>",
      "<p>Open a terminal in the extension folder and run <code>npm install &amp;&amp; npm --prefix webview-ui install &amp;&amp; npm run build</code>, then open this view again.</p>",
      "</body></html>",
    ].join("");
  }

  const nonce = crypto.randomBytes(16).toString("base64");
  const mediaUri = vscode.Uri.joinPath(extensionUri, "media", "webview");

  const toWebviewUri = (ref: string): string => {
    const clean = ref.replace(/^\.\//, "").replace(/^\//, "");
    return webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, clean)).toString();
  };

  html = html
    .replace(/(<script[^>]+src=["'])([^"']+)(["'][^>]*>)/g, (_m, a, src, b) =>
      src.startsWith("http") ? `${a}${src}${b}` : `${a}${toWebviewUri(src)}${b}`,
    )
    .replace(/(<link[^>]+href=["'])([^"']+)(["'][^>]*>)/g, (_m, a, href, b) =>
      href.startsWith("http") ? `${a}${href}${b}` : `${a}${toWebviewUri(href)}${b}`,
    )
    .replace(/<script/g, `<script nonce="${nonce}"`);

  const csp = [
    "default-src 'none';",
    `img-src ${webview.cspSource} data:;`,
    `font-src ${webview.cspSource};`,
    `style-src ${webview.cspSource} 'unsafe-inline';`,
    `script-src 'nonce-${nonce}';`,
  ].join(" ");

  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  if (/<head>/i.test(html)) {
    html = html.replace(/<head>/i, `<head>${cspMeta}`);
  } else {
    html = `${cspMeta}${html}`;
  }
  return html;
}
