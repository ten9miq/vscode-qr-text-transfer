import { randomBytes } from "node:crypto";

import * as vscode from "vscode";

import type { EncodedTransfer } from "../protocol/transfer";

export function showEncodeView(
  extensionUri: vscode.Uri,
  transfer: EncodedTransfer,
  qrSvgs: readonly string[],
): void {
  const panel = vscode.window.createWebviewPanel(
    "qrTextTransfer.encodeView",
    "QR Text Transfer",
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true },
  );
  panel.iconPath = undefined;
  panel.webview.html = createHtml(panel.webview, extensionUri, transfer, qrSvgs);
}

function createHtml(
  webview: vscode.Webview,
  _extensionUri: vscode.Uri,
  transfer: EncodedTransfer,
  qrSvgs: readonly string[],
): string {
  const nonce = randomBytes(16).toString("base64");
  const images = qrSvgs.map(
    (svg) => `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`,
  );
  const imageJson = safeJson(images);
  const compressionPercent =
    transfer.originalSize === 0
      ? "0.0"
      : ((transfer.payloadSize / transfer.originalSize) * 100).toFixed(1);
  const compressedLabel = transfer.compressionType === "B" ? "Brotli" : "Raw (Brotli was not smaller)";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <title>QR Text Transfer</title>
  <style nonce="${nonce}">
    :root { color-scheme: light dark; }
    body { margin: 0; padding: 24px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
    main { display: flex; flex-direction: column; align-items: center; gap: 18px; min-height: calc(100vh - 48px); }
    h1 { margin: 0; font-size: 1.5rem; }
    .controls { display: grid; grid-template-columns: repeat(5, auto); align-items: center; gap: 8px; }
    button { padding: 6px 12px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; border-radius: 2px; cursor: pointer; }
    button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: 0.5; cursor: default; }
    #position { min-width: 5rem; text-align: center; font-variant-numeric: tabular-nums; }
    .qr-frame { display: flex; justify-content: center; align-items: center; padding: 0; background: #fff; }
    #qr { display: block; width: min(72vmin, 720px); height: min(72vmin, 720px); }
    .stats { display: grid; grid-template-columns: auto auto; column-gap: 24px; row-gap: 6px; margin: 0; }
    .stats dt { font-weight: 600; }
    .stats dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
    .hint { margin: 0; color: var(--vscode-descriptionForeground); }
  </style>
</head>
<body>
  <main>
    <h1>QR Text Transfer</h1>
    <div class="controls" aria-label="QR navigation">
      <button id="first" type="button">First</button>
      <button id="previous" type="button">Previous</button>
      <span id="position" aria-live="polite"></span>
      <button id="next" type="button">Next</button>
      <button id="last" type="button">Last</button>
    </div>
    <div class="qr-frame"><img id="qr" alt="QR transfer packet"></div>
    <dl class="stats">
      <dt>Original:</dt><dd>${formatNumber(transfer.originalSize)} bytes</dd>
      <dt>Encoded payload:</dt><dd>${formatNumber(transfer.payloadSize)} bytes</dd>
      <dt>Compression:</dt><dd>${compressionPercent}% (${compressedLabel})</dd>
      <dt>Base45:</dt><dd>${formatNumber(transfer.base45Size)} chars</dd>
      <dt>QR count:</dt><dd>${formatNumber(transfer.packets.length)}</dd>
      <dt>Packet:</dt><dd id="packetStat"></dd>
    </dl>
    <p class="hint">Use Previous / Next or the Left / Right arrow keys.</p>
  </main>
  <script nonce="${nonce}">
    const images = ${imageJson};
    let current = 0;
    const qr = document.getElementById('qr');
    const position = document.getElementById('position');
    const packetStat = document.getElementById('packetStat');
    const first = document.getElementById('first');
    const previous = document.getElementById('previous');
    const next = document.getElementById('next');
    const last = document.getElementById('last');
    function render() {
      qr.src = images[current];
      qr.alt = 'QR transfer packet ' + (current + 1) + ' of ' + images.length;
      position.textContent = (current + 1) + ' / ' + images.length;
      packetStat.textContent = (current + 1) + ' / ' + images.length;
      first.disabled = previous.disabled = current === 0;
      next.disabled = last.disabled = current === images.length - 1;
    }
    first.addEventListener('click', () => { current = 0; render(); });
    previous.addEventListener('click', () => { if (current > 0) current -= 1; render(); });
    next.addEventListener('click', () => { if (current < images.length - 1) current += 1; render(); });
    last.addEventListener('click', () => { current = images.length - 1; render(); });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' && current > 0) { current -= 1; render(); }
      if (event.key === 'ArrowRight' && current < images.length - 1) { current += 1; render(); }
    });
    render();
  </script>
</body>
</html>`;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}
