import type * as vscode from "vscode";

const CABLE_ART = `<svg class="plate" viewBox="0 0 320 180" role="img" aria-labelledby="art-cable-title">
<title id="art-cable-title">A phone plugged into a laptop with a USB cable</title>
<rect x="0" y="0" width="320" height="180" fill="#f4efe6"/>
<circle cx="288" cy="34" r="6" fill="#e58a3a"/>
<circle cx="24" cy="146" r="4" fill="#3aa39a"/>
<path d="M59 140 C 59 166, 96 168, 114 158 C 136 146, 134 124, 170 118" fill="none" stroke="#e58a3a" stroke-width="5" stroke-linecap="round"/>
<rect x="52" y="135" width="14" height="9" rx="2.5" fill="#e58a3a"/>
<rect x="160" y="113" width="14" height="9" rx="2.5" fill="#e58a3a"/>
<rect x="36" y="52" width="46" height="88" rx="9" fill="#2f3540"/>
<rect x="41" y="60" width="36" height="66" rx="4" fill="#ffffff"/>
<rect x="53" y="55.5" width="12" height="3" rx="1.5" fill="#59616e"/>
<circle cx="59" cy="132" r="2.5" fill="#59616e"/>
<rect x="170" y="48" width="118" height="72" rx="8" fill="#2f3540"/>
<rect x="178" y="56" width="102" height="54" rx="4" fill="#dbe9f6"/>
<path d="M190 96 C 198 82, 210 82, 218 96 C 226 86, 238 86, 246 96" fill="none" stroke="#2f7fc4" stroke-width="3" stroke-linecap="round"/>
<circle cx="258" cy="70" r="5" fill="#e58a3a"/>
<rect x="158" y="122" width="142" height="10" rx="4" fill="#59616e"/>
<rect x="212" y="125" width="34" height="4" rx="2" fill="#2f3540"/>
</svg>`;

const WIFI_ART = `<svg class="plate" viewBox="0 0 320 180" role="img" aria-labelledby="art-wifi-title">
<title id="art-wifi-title">A phone and a laptop sharing Wi-Fi</title>
<rect x="0" y="0" width="320" height="180" fill="#f4efe6"/>
<circle cx="30" cy="34" r="5" fill="#e58a3a"/>
<circle cx="290" cy="142" r="5" fill="#3aa39a"/>
<rect x="28" y="54" width="46" height="88" rx="9" fill="#2f3540"/>
<rect x="33" y="62" width="36" height="66" rx="4" fill="#ffffff"/>
<rect x="45" y="57.5" width="12" height="3" rx="1.5" fill="#59616e"/>
<circle cx="51" cy="134" r="2.5" fill="#59616e"/>
<rect x="184" y="50" width="112" height="70" rx="8" fill="#2f3540"/>
<rect x="192" y="58" width="96" height="52" rx="4" fill="#dbe9f6"/>
<path d="M204 96 C 212 84, 224 84, 232 96 C 240 88, 252 88, 260 96" fill="none" stroke="#2f7fc4" stroke-width="3" stroke-linecap="round"/>
<rect x="172" y="122" width="136" height="10" rx="4" fill="#59616e"/>
<rect x="226" y="125" width="34" height="4" rx="2" fill="#2f3540"/>
<circle cx="132" cy="112" r="5" fill="#2f7fc4"/>
<path d="M120.7 100.7 A 16 16 0 0 1 143.3 100.7" fill="none" stroke="#2f7fc4" stroke-width="5" stroke-linecap="round"/>
<path d="M112.2 92.2 A 28 28 0 0 1 151.8 92.2" fill="none" stroke="#2f7fc4" stroke-width="5" stroke-linecap="round"/>
<path d="M103.7 83.7 A 40 40 0 0 1 160.3 83.7" fill="none" stroke="#2f7fc4" stroke-width="5" stroke-linecap="round"/>
</svg>`;

const TAKE_SHOT_ART = `<svg class="plate" viewBox="0 0 320 180" role="img" aria-labelledby="art-shot-title">
<title id="art-shot-title">A hand pressing a big blue button with a camera icon</title>
<rect x="0" y="0" width="320" height="180" fill="#f4efe6"/>
<rect x="36" y="20" width="152" height="140" rx="12" fill="#ffffff" stroke="#d8d0c0" stroke-width="1.5"/>
<rect x="50" y="34" width="44" height="6" rx="3" fill="#c9c2b4"/>
<rect x="50" y="48" width="124" height="24" rx="6" fill="#f4efe6" stroke="#e0d8c9"/>
<rect x="58" y="54" width="9" height="12" rx="2" fill="none" stroke="#2f3540" stroke-width="1.5"/>
<rect x="73" y="55" width="36" height="4" rx="2" fill="#2f3540"/>
<rect x="73" y="62" width="24" height="3" rx="1.5" fill="#c9c2b4"/>
<circle cx="160" cy="60" r="3" fill="#3aa39a"/>
<rect x="50" y="80" width="124" height="30" rx="7" fill="#2f7fc4"/>
<rect x="102" y="91" width="22" height="14" rx="3" fill="#ffffff"/>
<rect x="108" y="88" width="10" height="4" rx="1.5" fill="#ffffff"/>
<circle cx="113" cy="98" r="4" fill="#2f7fc4"/>
<rect x="50" y="120" width="124" height="28" rx="6" fill="#f4efe6" stroke="#e0d8c9"/>
<rect x="57" y="126" width="28" height="16" rx="3" fill="#dbe9f6"/>
<circle cx="66" cy="132" r="3" fill="#e58a3a"/>
<rect x="92" y="128" width="46" height="4" rx="2" fill="#2f3540"/>
<rect x="92" y="136" width="32" height="3" rx="1.5" fill="#c9c2b4"/>
<path d="M194 84 l-7 -4 M194 110 l-7 4" fill="none" stroke="#e58a3a" stroke-width="3" stroke-linecap="round"/>
<rect x="196" y="89" width="56" height="13" rx="6.5" fill="#f0b48c"/>
<rect x="244" y="76" width="46" height="58" rx="16" fill="#f0b48c"/>
<path d="M246 104 h32" fill="none" stroke="#d9946b" stroke-width="2" stroke-linecap="round"/>
</svg>`;

const PICK_PHOTOS_ART = `<svg class="plate" viewBox="0 0 320 180" role="img" aria-labelledby="art-pick-title">
<title id="art-pick-title">Photo cards with tick boxes and a clipboard</title>
<rect x="0" y="0" width="320" height="180" fill="#f4efe6"/>
<rect x="20" y="46" width="62" height="82" rx="8" fill="#ffffff" stroke="#d8d0c0" stroke-width="1.5"/>
<rect x="26" y="52" width="50" height="42" rx="4" fill="#d9eee9"/>
<path d="M30 86 C 38 74, 46 74, 54 82 C 60 76, 66 76, 72 82 L72 90 H30 Z" fill="#3aa39a"/>
<circle cx="64" cy="62" r="4" fill="#e58a3a"/>
<rect x="26" y="100" width="40" height="4" rx="2" fill="#2f3540"/>
<rect x="26" y="109" width="28" height="3" rx="1.5" fill="#c9c2b4"/>
<rect x="26" y="52" width="12" height="12" rx="3" fill="#2f7fc4"/>
<path d="M29 58 l2.5 2.5 l4.5 -5" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="92" y="30" width="62" height="82" rx="8" fill="#ffffff" stroke="#d8d0c0" stroke-width="1.5"/>
<rect x="98" y="36" width="50" height="42" rx="4" fill="#dbe9f6"/>
<path d="M102 70 C 110 58, 118 58, 126 66 C 132 60, 138 60, 144 66 L144 74 H102 Z" fill="#2f7fc4"/>
<circle cx="136" cy="46" r="4" fill="#e58a3a"/>
<rect x="98" y="84" width="40" height="4" rx="2" fill="#2f3540"/>
<rect x="98" y="93" width="28" height="3" rx="1.5" fill="#c9c2b4"/>
<rect x="98" y="36" width="12" height="12" rx="3" fill="#ffffff" stroke="#8a8375" stroke-width="1.2"/>
<rect x="164" y="50" width="56" height="76" rx="8" fill="#ffffff" stroke="#d8d0c0" stroke-width="1.5"/>
<rect x="170" y="56" width="44" height="38" rx="4" fill="#fbe3c9"/>
<circle cx="200" cy="68" r="5" fill="#e58a3a"/>
<path d="M174 88 C 180 78, 188 78, 194 84 C 198 80, 204 80, 210 86 L210 90 H174 Z" fill="#e58a3a" opacity="0.7"/>
<rect x="170" y="100" width="34" height="4" rx="2" fill="#2f3540"/>
<rect x="170" y="109" width="24" height="3" rx="1.5" fill="#c9c2b4"/>
<rect x="170" y="56" width="12" height="12" rx="3" fill="#2f7fc4"/>
<path d="M173 62 l2.5 2.5 l4.5 -5" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="238" y="64" width="56" height="86" rx="8" fill="#3aa39a"/>
<rect x="245" y="76" width="42" height="62" rx="4" fill="#ffffff"/>
<rect x="256" y="58" width="20" height="12" rx="4" fill="#2f3540"/>
<rect x="251" y="88" width="30" height="4" rx="2" fill="#c9c2b4"/>
<rect x="251" y="98" width="24" height="4" rx="2" fill="#c9c2b4"/>
<rect x="251" y="108" width="28" height="4" rx="2" fill="#c9c2b4"/>
<circle cx="286" cy="132" r="13" fill="#2f7fc4"/>
<path d="M280 132 l4 4 l8 -8" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const GUIDE_STYLES = `
:root { color-scheme: light dark; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--vscode-editor-background);
  color: var(--vscode-editor-foreground);
  font-family: var(--vscode-font-family);
  font-size: var(--vscode-font-size);
  line-height: 1.55;
}
main {
  max-width: 760px;
  margin: 0 auto;
  padding: 30px 30px 56px;
}
a { color: var(--vscode-textLink-foreground); }
code {
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 0.95em;
  background: var(--vscode-textCodeBlock-background, rgba(128, 128, 128, 0.18));
  padding: 1px 5px;
  border-radius: 4px;
}
.eyebrow {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--vscode-descriptionForeground);
}
h1 { font-size: 27px; line-height: 1.2; margin: 0 0 8px; }
.lead { margin: 0 0 16px; color: var(--vscode-descriptionForeground); font-size: 15px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; }
.chips a {
  display: inline-block;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  background: var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.12));
  color: var(--vscode-foreground);
  text-decoration: none;
  font-size: 12px;
}
.chips a:hover { background: var(--vscode-list-hoverBackground); }
.flow {
  display: grid;
  grid-template-columns: 1fr auto 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  margin-bottom: 34px;
}
.flow-step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 12px 10px;
  text-align: center;
  border-radius: 12px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  background: var(--vscode-sideBar-background);
}
.flow-step strong { font-size: 13px; }
.flow-step span:last-child { font-size: 11px; color: var(--vscode-descriptionForeground); }
.flow-num {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 4px;
}
.flow-arrow { color: var(--vscode-descriptionForeground); font-size: 18px; }
.chapter { scroll-margin-top: 12px; margin-top: 36px; }
.chapter h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 20px;
  margin: 0 0 14px;
}
.chapter-num {
  width: 26px;
  height: 26px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  font-size: 13px;
  font-weight: 700;
}
.plate {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  background: #f4efe6;
}
.choice-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.choice-card h3 { font-size: 15px; margin: 10px 0 6px; }
.choice-card ol { margin: 0; padding-left: 20px; font-size: 13px; }
.choice-card li { margin: 4px 0; }
.note {
  margin: 14px 0 0;
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.12));
  color: var(--vscode-descriptionForeground);
  font-size: 12.5px;
}
.chapter > .note { margin: 0 0 18px; }
.author {
  margin-top: 40px;
  padding-top: 16px;
  border-top: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  color: var(--vscode-descriptionForeground);
  font-size: 13px;
}
.author p { margin: 0; }
.split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
  align-items: center;
}
.split.reverse .plate { order: 2; }
.split.reverse .split-text { order: 1; }
.split-text p { margin: 0 0 10px; }
.split-text p:last-child { margin-bottom: 0; }
.copy-flow { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
.copy-case {
  display: flex;
  align-items: baseline;
  gap: 7px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.12));
  font-size: 12.5px;
}
.copy-case .big { font-size: 17px; font-weight: 700; color: var(--vscode-textLink-foreground); }
.copy-case .arrow { color: var(--vscode-descriptionForeground); }
.fix-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 14px;
}
.fix-card {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  background: var(--vscode-sideBar-background);
}
.fix-card h3 { font-size: 14px; margin: 0 0 4px; }
.fix-card p { margin: 0; font-size: 12.5px; color: var(--vscode-descriptionForeground); }
.fold {
  margin-top: 18px;
  border-radius: 12px;
  border: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  background: var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.1));
}
.fold summary {
  cursor: pointer;
  padding: 11px 14px;
  font-weight: 600;
  font-size: 13px;
}
.fold[open] summary {
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.3));
  margin-bottom: 10px;
}
.fold-body { padding: 0 14px 14px; font-size: 13px; }
.fold-body h3 { font-size: 13px; margin: 12px 0 3px; }
.fold-body p { margin: 0 0 6px; color: var(--vscode-descriptionForeground); }
table { border-collapse: collapse; width: 100%; margin-top: 6px; font-size: 12.5px; }
th, td {
  text-align: left;
  vertical-align: top;
  padding: 7px 9px;
  border-bottom: 1px solid var(--vscode-panel-border, rgba(128, 128, 128, 0.25));
}
th {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--vscode-descriptionForeground);
}
@media (max-width: 640px) {
  main { padding: 22px 18px 44px; }
  .flow { grid-template-columns: 1fr; }
  .flow-arrow { transform: rotate(90deg); justify-self: center; }
  .choice-grid, .split { grid-template-columns: 1fr; }
  .split.reverse .plate, .split.reverse .split-text { order: 0; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
}
`;

export function buildGuideHtml(webview: Pick<vscode.Webview, "cspSource">): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Mobile Screenshot Guide</title>
<style>${GUIDE_STYLES}</style>
</head>
<body>
<main>
<header class="hero">
  <p class="eyebrow">Mobile Screenshot</p>
  <h1>Connect a phone. Take a picture. Find it here.</h1>
  <p class="lead">Three short steps. It takes about a minute.</p>
  <nav class="chips" aria-label="Guide sections">
    <a href="#connect">1. Connect</a>
    <a href="#take">2. Take a picture</a>
    <a href="#photos">3. Pick photos</a>
    <a href="#fix">Fix a problem</a>
  </nav>
</header>

<section class="flow" aria-label="How it works">
  <div class="flow-step"><span class="flow-num">1</span><strong>Connect</strong><span>Cable or Wi-Fi</span></div>
  <div class="flow-arrow" aria-hidden="true">&#8594;</div>
  <div class="flow-step"><span class="flow-num">2</span><strong>Take a picture</strong><span>Press the blue button</span></div>
  <div class="flow-arrow" aria-hidden="true">&#8594;</div>
  <div class="flow-step"><span class="flow-num">3</span><strong>Use it</strong><span>Open, copy or delete</span></div>
</section>

<section id="connect" class="chapter">
  <h2><span class="chapter-num">1</span> Connect your phone</h2>
  <p class="note">First time on Android? Open Settings &gt; About phone and tap <strong>Build number</strong> 7 times. On Samsung it is under <strong>Software information</strong>. Then open <strong>Developer options</strong>.</p>
  <div class="choice-grid">
    <article class="choice-card">
      ${CABLE_ART}
      <h3>With a cable</h3>
      <ol>
        <li>Turn on <strong>USB debugging</strong> in Developer options.</li>
        <li>Plug the phone into the computer.</li>
        <li>Tap <strong>Allow</strong> on the phone.</li>
      </ol>
    </article>
    <article class="choice-card">
      ${WIFI_ART}
      <h3>Over Wi-Fi</h3>
      <ol>
        <li>Put the phone and computer on the <strong>same Wi-Fi</strong>.</li>
        <li>Turn on <strong>Wireless debugging</strong>, then tap <strong>Pair device with QR code</strong>.</li>
        <li>Press <strong>Connect over Wi-Fi</strong> in the sidebar and point the phone at the QR code. If your tools are older, tap <strong>Pair device with pairing code</strong> and type the 6-digit code on the Pairing code tab instead.</li>
        <li>On the phone, tick <strong>Always allow on this network</strong> when asked.</li>
      </ol>
    </article>
  </div>
  <p class="note">No terminal commands needed. Pair once, then the phone joins on its own when it is back on that Wi-Fi. iPhone needs a Mac with Xcode.</p>
</section>

<section id="take" class="chapter">
  <h2><span class="chapter-num">2</span> Take the picture</h2>
  <div class="split">
    ${TAKE_SHOT_ART}
    <div class="split-text">
      <p>Press <strong>Take screenshot</strong> in the sidebar.</p>
      <p>Keep the phone unlocked while it takes the picture.</p>
      <p>The photo shows up below right away and is saved in your <code>screenshots</code> folder.</p>
    </div>
  </div>
</section>

<section id="photos" class="chapter">
  <h2><span class="chapter-num">3</span> Pick your photos</h2>
  <div class="split reverse">
    ${PICK_PHOTOS_ART}
    <div class="split-text">
      <p>Click a photo to open it. The small buttons on each card open it, copy its path, show it in the folder, or delete it.</p>
      <p>Tick the small box on each photo you want. A bar appears with <strong>Copy images</strong>, <strong>Delete</strong> and <strong>Clear</strong>.</p>
      <div class="copy-flow">
        <div class="copy-case"><span class="big">1</span><span>photo</span><span class="arrow">&#8594;</span><strong>picture on your clipboard</strong></div>
        <div class="copy-case"><span class="big">2+</span><span>photos</span><span class="arrow">&#8594;</span><strong>files on your clipboard</strong></div>
      </div>
      <p class="note">Paste into a chat or document. Delete asks once, then removes them all.</p>
    </div>
  </div>
</section>

<section id="fix" class="chapter">
  <h2><span class="chapter-num">4</span> If something is off</h2>
  <div class="fix-grid">
    <div class="fix-card">
      <h3>Phone not showing up</h3>
      <p>Unlock the phone and tap Allow. Check the cable, or that both are on the same Wi-Fi. For Wi-Fi, press <strong>Connect over Wi-Fi</strong> and scan the QR code. Older tools can use the 6-digit pairing code instead. Guest or office Wi-Fi often blocks discovery. Then press <strong>Check again</strong>.</p>
    </div>
    <div class="fix-card">
      <h3>Black or blank photo</h3>
      <p>Locked screens and banking apps block screenshots. Unlock the phone and try again.</p>
    </div>
    <div class="fix-card">
      <h3>Android tools missing</h3>
      <p>Install Android SDK Platform-Tools. If adb still is not found, set <code>adbPath</code> to the full path of <code>adb</code>.</p>
    </div>
  </div>
</section>

<details class="fold">
  <summary>More help</summary>
  <div class="fold-body">
    <h3>Pick a different phone</h3>
    <p>If you have more than one phone, click the phone card at the top and choose one. <strong>Refresh devices</strong> checks again.</p>
    <h3>Photos missing from the list</h3>
    <p>Check the <code>outputFolder</code> setting. Photos that other tools put in that folder also show up.</p>
    <h3>iPhone</h3>
    <p>iPhone screenshots need a Mac with Xcode. Simulators show up on their own. For a real iPhone, turn on Developer Mode and trust the computer.</p>
  </div>
</details>

<details class="fold">
  <summary>Settings, if you need them</summary>
  <div class="fold-body">
    <table>
      <thead>
        <tr><th>Setting</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td><code>mobileScreenshot.outputFolder</code></td><td>Where photos are saved. The default is <code>screenshots</code> inside your workspace folder. A full path also works.</td></tr>
        <tr><td><code>mobileScreenshot.filenamePattern</code></td><td>How files are named. You can use <code>{platform}</code>, <code>{device}</code>, <code>{date}</code>, <code>{time}</code>, and <code>{timestamp}</code>. The name must end in <code>.png</code>.</td></tr>
        <tr><td><code>mobileScreenshot.adbPath</code></td><td>Where the adb program is. Leave it as <code>adb</code> unless adb is not on your PATH.</td></tr>
        <tr><td><code>mobileScreenshot.commandTimeoutSeconds</code></td><td>How long to wait for one phone command. The default is 20 seconds.</td></tr>
        <tr><td><code>mobileScreenshot.useDevicectlForIosDevices</code></td><td>Use <code>xcrun devicectl</code> for real iPhones. Needs Xcode 26.6 or newer on a Mac. Turn it off to only list simulators.</td></tr>
      </tbody>
    </table>
  </div>
</details>
</main>
<footer class="author">
  <p>By Amit Narwal · <a href="https://amitnarwal.com">amitnarwal.com</a></p>
</footer>
</body>
</html>`;
}
