import { randomBytes } from "node:crypto";

import * as vscode from "vscode";

import type { EncodedTransfer } from "../protocol/transfer";

export type QrDisplayMode = "protocol" | "plain";

export interface ProtocolQrResult {
  transfer: EncodedTransfer;
  qrSvgs: readonly string[];
}

export interface PlainQrResult {
  originalSize: number;
  qrSvgs: readonly string[];
}

export interface EncodeViewOptions {
  initialMode: QrDisplayMode;
  initialProtocol?: ProtocolQrResult;
  initialPlain?: PlainQrResult;
  generateProtocol: () => Promise<ProtocolQrResult>;
  generatePlain: () => Promise<PlainQrResult>;
}

interface ViewData {
  images: readonly string[];
  imageAltPrefix: string;
  stats: readonly (readonly [string, string])[];
  hint: string;
}

interface GenerateMessage {
  type: "generate";
  mode: QrDisplayMode;
}

export function showEncodeView(options: EncodeViewOptions): void {
  const panel = vscode.window.createWebviewPanel(
    "qrTextTransfer.encodeView",
    "QR Text Transfer",
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  const cache = new Map<QrDisplayMode, ViewData>();
  if (options.initialProtocol) {
    cache.set("protocol", protocolViewData(options.initialProtocol));
  }
  if (options.initialPlain) {
    cache.set("plain", plainViewData(options.initialPlain));
  }

  let disposed = false;
  const pending = new Map<QrDisplayMode, Promise<ViewData>>();
  panel.onDidDispose(() => {
    disposed = true;
  });
  panel.webview.onDidReceiveMessage(async (message: unknown) => {
    if (!isGenerateMessage(message)) {
      return;
    }

    const cached = cache.get(message.mode);
    if (cached) {
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeReady",
          mode: message.mode,
          data: cached,
        });
      }
      return;
    }

    let generation = pending.get(message.mode);
    if (!generation) {
      generation = generateViewData(message.mode, options);
      pending.set(message.mode, generation);
    }

    try {
      const data = await generation;
      cache.set(message.mode, data);
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeReady",
          mode: message.mode,
          data,
        });
      }
    } catch (error) {
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeError",
          mode: message.mode,
          message: errorMessage(error),
        });
      }
    } finally {
      pending.delete(message.mode);
    }
  });

  panel.webview.html = createHtml(panel.webview, options.initialMode, cache);
}

async function generateViewData(
  mode: QrDisplayMode,
  options: EncodeViewOptions,
): Promise<ViewData> {
  if (mode === "plain") {
    return plainViewData(await options.generatePlain());
  }
  return protocolViewData(await options.generateProtocol());
}

function protocolViewData(result: ProtocolQrResult): ViewData {
  const { transfer, qrSvgs } = result;
  const compressionPercent =
    transfer.originalSize === 0
      ? "0.0"
      : ((transfer.payloadSize / transfer.originalSize) * 100).toFixed(1);
  const compressedLabel =
    transfer.compressionType === "B"
      ? "Brotli"
      : "Raw (Brotli was not smaller)";

  return {
    images: qrSvgs.map(svgDataUrl),
    imageAltPrefix: "QTXT1 transfer packet",
    stats: [
      ["Original", `${formatNumber(transfer.originalSize)} bytes (UTF-8)`],
      ["Encoded payload", `${formatNumber(transfer.payloadSize)} bytes`],
      ["Compression", `${compressionPercent}% (${compressedLabel})`],
      ["Base45", `${formatNumber(transfer.base45Size)} chars`],
      ["Protocol", "QTXT1"],
      ["QR count", formatNumber(transfer.packets.length)],
    ],
    hint: "Use Previous / Next or the Left / Right arrow keys.",
  };
}

function plainViewData(result: PlainQrResult): ViewData {
  return {
    images: result.qrSvgs.map(svgDataUrl),
    imageAltPrefix: "Plain text QR code",
    stats: [
      ["Original", `${formatNumber(result.originalSize)} bytes (UTF-8)`],
      ["Encoded payload", `${formatNumber(result.originalSize)} bytes (UTF-8 text)`],
      ["Compression", "None"],
      ["Base45", "Not used"],
      ["Protocol", "None (plain text)"],
      ["QR count", formatNumber(result.qrSvgs.length)],
    ],
    hint:
      result.qrSvgs.length === 1
        ? "Scanning this QR code returns the original text directly."
        : "Scan in display order and concatenate the results without separators.",
  };
}

function createHtml(
  webview: vscode.Webview,
  initialMode: QrDisplayMode,
  cache: ReadonlyMap<QrDisplayMode, ViewData>,
): string {
  const nonce = randomBytes(16).toString("base64");
  const initialData: Partial<Record<QrDisplayMode, ViewData>> = {};
  for (const [mode, data] of cache) {
    initialData[mode] = data;
  }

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
    .mode { display: flex; align-items: center; gap: 8px; }
    .mode input { width: 16px; height: 16px; }
    .mode label { cursor: pointer; }
    .controls { display: grid; grid-template-columns: repeat(5, auto); align-items: center; gap: 8px; }
    button { padding: 6px 12px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; border-radius: 2px; cursor: pointer; }
    button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: 0.5; cursor: default; }
    #position { min-width: 5rem; text-align: center; font-variant-numeric: tabular-nums; }
    .qr-area { display: grid; place-items: center; width: min(72vmin, 720px); height: min(72vmin, 720px); min-width: 240px; min-height: 240px; }
    .qr-frame { display: flex; justify-content: center; align-items: center; background: #fff; }
    #qr { display: block; width: min(72vmin, 720px); height: min(72vmin, 720px); }
    .loading { display: flex; flex-direction: column; align-items: center; gap: 12px; color: var(--vscode-descriptionForeground); }
    .spinner { width: 32px; height: 32px; border: 4px solid var(--vscode-progressBar-background); border-right-color: transparent; border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .error { max-width: 720px; color: var(--vscode-errorForeground); text-align: center; white-space: pre-wrap; }
    .stats { display: grid; grid-template-columns: auto auto; column-gap: 24px; row-gap: 6px; margin: 0; }
    .stats dt { font-weight: 600; }
    .stats dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
    .hint { margin: 0; color: var(--vscode-descriptionForeground); text-align: center; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <main>
    <h1>QR Text Transfer</h1>
    <div class="mode">
      <input id="plainMode" type="checkbox"${initialMode === "plain" ? " checked" : ""}>
      <label for="plainMode">Plain text QR (no QTXT1 protocol, compression, or Base45)</label>
    </div>
    <div id="controls" class="controls" aria-label="QR navigation" hidden>
      <button id="first" type="button">First</button>
      <button id="previous" type="button">Previous</button>
      <span id="position" aria-live="polite"></span>
      <button id="next" type="button">Next</button>
      <button id="last" type="button">Last</button>
    </div>
    <div class="qr-area">
      <div id="loading" class="loading" hidden>
        <span class="spinner" aria-hidden="true"></span>
        <span>Generating QR code...</span>
      </div>
      <div id="error" class="error" role="alert" hidden></div>
      <div id="qrFrame" class="qr-frame" hidden><img id="qr"></div>
    </div>
    <dl id="stats" class="stats" hidden></dl>
    <p id="hint" class="hint" hidden></p>
  </main>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const cache = ${safeJson(initialData)};
    let mode = ${safeJson(initialMode)};
    let current = 0;
    const plainMode = document.getElementById('plainMode');
    const controls = document.getElementById('controls');
    const qrFrame = document.getElementById('qrFrame');
    const qr = document.getElementById('qr');
    const loading = document.getElementById('loading');
    const error = document.getElementById('error');
    const stats = document.getElementById('stats');
    const hint = document.getElementById('hint');
    const position = document.getElementById('position');
    const first = document.getElementById('first');
    const previous = document.getElementById('previous');
    const next = document.getElementById('next');
    const last = document.getElementById('last');

    function requestMode(nextMode) {
      mode = nextMode;
      current = 0;
      const data = cache[mode];
      if (data) {
        render(data);
        return;
      }
      showLoading();
      vscode.postMessage({ type: 'generate', mode });
    }

    function showLoading() {
      controls.hidden = true;
      qrFrame.hidden = true;
      error.hidden = true;
      stats.hidden = true;
      hint.hidden = true;
      loading.hidden = false;
    }

    function showError(message) {
      controls.hidden = true;
      qrFrame.hidden = true;
      loading.hidden = true;
      stats.hidden = true;
      hint.hidden = true;
      error.textContent = message;
      error.hidden = false;
    }

    function render(data) {
      loading.hidden = true;
      error.hidden = true;
      qr.src = data.images[current];
      qr.alt = data.imageAltPrefix + (data.images.length > 1 ? ' ' + (current + 1) + ' of ' + data.images.length : '');
      qrFrame.hidden = false;
      controls.hidden = data.images.length <= 1;
      position.textContent = (current + 1) + ' / ' + data.images.length;
      first.disabled = previous.disabled = current === 0;
      next.disabled = last.disabled = current === data.images.length - 1;

      stats.replaceChildren();
      for (const pair of data.stats) {
        const term = document.createElement('dt');
        term.textContent = pair[0] + ':';
        const description = document.createElement('dd');
        description.textContent = pair[1];
        stats.append(term, description);
      }
      if (data.images.length > 1) {
        const term = document.createElement('dt');
        term.textContent = 'Packet:';
        const description = document.createElement('dd');
        description.textContent = (current + 1) + ' / ' + data.images.length;
        stats.append(term, description);
      }
      stats.hidden = false;
      hint.textContent = data.hint;
      hint.hidden = false;
    }

    plainMode.addEventListener('change', () => {
      requestMode(plainMode.checked ? 'plain' : 'protocol');
    });
    first.addEventListener('click', () => { current = 0; render(cache[mode]); });
    previous.addEventListener('click', () => { if (current > 0) current -= 1; render(cache[mode]); });
    next.addEventListener('click', () => { if (current < cache[mode].images.length - 1) current += 1; render(cache[mode]); });
    last.addEventListener('click', () => { current = cache[mode].images.length - 1; render(cache[mode]); });
    document.addEventListener('keydown', (event) => {
      const data = cache[mode];
      if (!data) return;
      if (event.key === 'ArrowLeft' && current > 0) { current -= 1; render(data); }
      if (event.key === 'ArrowRight' && current < data.images.length - 1) { current += 1; render(data); }
    });
    window.addEventListener('message', (event) => {
      const message = event.data;
      if (message.type === 'modeReady') {
        cache[message.mode] = message.data;
        if (message.mode === mode) {
          current = 0;
          render(message.data);
        }
      } else if (message.type === 'modeError' && message.mode === mode) {
        showError('QR Text Transfer: ' + message.message);
      }
    });

    requestMode(mode);
  </script>
</body>
</html>`;
}

function isGenerateMessage(message: unknown): message is GenerateMessage {
  if (typeof message !== "object" || message === null) {
    return false;
  }
  const candidate = message as Partial<GenerateMessage>;
  return (
    candidate.type === "generate" &&
    (candidate.mode === "protocol" || candidate.mode === "plain")
  );
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
