import { randomBytes } from "node:crypto";

import * as vscode from "vscode";

import {
  MAX_MAX_QR_VERSION,
  MIN_MAX_QR_VERSION,
} from "../config";
import { localizeErrorMessage } from "../localization";
import type { EncodedTransfer } from "../protocol/transfer";
import { qrVersionFromSvg } from "../qr/generator";

const MAX_VIEW_CACHE_ENTRIES = 6;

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
  initialMaxQrVersion: number;
  initialProtocol?: ProtocolQrResult;
  initialPlain?: PlainQrResult;
  generateProtocol: (maxQrVersion: number) => Promise<ProtocolQrResult>;
  generatePlain?: (maxQrVersion: number) => Promise<PlainQrResult>;
}

interface ViewData {
  images: readonly string[];
  versions: readonly number[];
  maxQrVersion: number;
  imageAltPrefix: string;
  stats: readonly (readonly [string, string])[];
  hint: string;
}

interface GenerateMessage {
  type: "generate";
  mode: QrDisplayMode;
  maxQrVersion: number;
  requestId: number;
}

export function showEncodeView(options: EncodeViewOptions): void {
  const panel = vscode.window.createWebviewPanel(
    "qrTextTransfer.encodeView",
    "QR Text Transfer",
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true },
  );

  const cache = new Map<string, ViewData>();
  if (options.initialProtocol) {
    setCachedView(
      cache,
      viewCacheKey("protocol", options.initialMaxQrVersion),
      protocolViewData(options.initialProtocol, options.initialMaxQrVersion),
    );
  }
  if (options.initialPlain) {
    setCachedView(
      cache,
      viewCacheKey("plain", options.initialMaxQrVersion),
      plainViewData(options.initialPlain, options.initialMaxQrVersion),
    );
  }

  let disposed = false;
  const pending = new Map<string, Promise<ViewData>>();
  panel.onDidDispose(() => {
    disposed = true;
  });
  panel.webview.onDidReceiveMessage(async (message: unknown) => {
    if (!isGenerateMessage(message) || (message.mode === "plain" && !options.generatePlain)) {
      return;
    }

    const key = viewCacheKey(message.mode, message.maxQrVersion);
    const cached = cache.get(key);
    if (cached) {
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeReady",
          mode: message.mode,
          maxQrVersion: message.maxQrVersion,
          requestId: message.requestId,
          data: cached,
        });
      }
      return;
    }

    let generation = pending.get(key);
    if (!generation) {
      generation = generateViewData(
        message.mode,
        message.maxQrVersion,
        options,
      );
      pending.set(key, generation);
    }

    try {
      const data = await generation;
      setCachedView(cache, key, data);
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeReady",
          mode: message.mode,
          maxQrVersion: message.maxQrVersion,
          requestId: message.requestId,
          data,
        });
      }
    } catch (error) {
      if (!disposed) {
        await panel.webview.postMessage({
          type: "modeError",
          mode: message.mode,
          maxQrVersion: message.maxQrVersion,
          requestId: message.requestId,
          message: localizeErrorMessage(error),
        });
      }
    } finally {
      pending.delete(key);
    }
  });

  panel.webview.html = createHtml(
    panel.webview,
    options.initialMode,
    options.initialMaxQrVersion,
    cache,
    !!options.generatePlain,
  );
  panel.reveal(panel.viewColumn, false);
}

async function generateViewData(
  mode: QrDisplayMode,
  maxQrVersion: number,
  options: EncodeViewOptions,
): Promise<ViewData> {
  if (mode === "plain") {
    return plainViewData(
      await options.generatePlain!(maxQrVersion),
      maxQrVersion,
    );
  }
  return protocolViewData(
    await options.generateProtocol(maxQrVersion),
    maxQrVersion,
  );
}

function protocolViewData(
  result: ProtocolQrResult,
  maxQrVersion: number,
): ViewData {
  const { transfer, qrSvgs } = result;
  const compressionPercent =
    transfer.originalSize === 0
      ? "0.0"
      : ((transfer.payloadSize / transfer.originalSize) * 100).toFixed(1);
  const compressedLabel =
    transfer.compressionType === "B"
      ? "Brotli"
      : vscode.l10n.t("Raw (Brotli was not smaller)");

  return {
    images: qrSvgs.map(svgDataUrl),
    versions: qrSvgs.map(qrVersionFromSvg),
    maxQrVersion,
    imageAltPrefix: vscode.l10n.t("{protocol} transfer packet", { protocol: transfer.protocolVersion }),
    stats: [
      ...(transfer.fileName ? [[vscode.l10n.t("File name"), transfer.fileName] as const] : []),
      [
        vscode.l10n.t("Original"),
        transfer.fileName
          ? vscode.l10n.t("{count} bytes", { count: formatNumber(transfer.originalSize) })
          : vscode.l10n.t("{count} bytes (UTF-8)", { count: formatNumber(transfer.originalSize) }),
      ],
      [
        vscode.l10n.t("Encoded payload"),
        vscode.l10n.t("{count} bytes", {
          count: formatNumber(transfer.payloadSize),
        }),
      ],
      [
        vscode.l10n.t("Compression"),
        vscode.l10n.t("{percent}% ({method})", {
          percent: compressionPercent,
          method: compressedLabel,
        }),
      ],
      [
        "Base45",
        vscode.l10n.t("{count} chars", {
          count: formatNumber(transfer.base45Size),
        }),
      ],
      [vscode.l10n.t("Protocol"), transfer.protocolVersion],
      [vscode.l10n.t("QR count"), formatNumber(transfer.packets.length)],
    ],
    hint: vscode.l10n.t(
      "Use Previous / Next or the Left / Right arrow keys.",
    ),
  };
}

function plainViewData(
  result: PlainQrResult,
  maxQrVersion: number,
): ViewData {
  return {
    images: result.qrSvgs.map(svgDataUrl),
    versions: result.qrSvgs.map(qrVersionFromSvg),
    maxQrVersion,
    imageAltPrefix: vscode.l10n.t("Plain text QR code"),
    stats: [
      [
        vscode.l10n.t("Original"),
        vscode.l10n.t("{count} bytes (UTF-8)", {
          count: formatNumber(result.originalSize),
        }),
      ],
      [
        vscode.l10n.t("Encoded payload"),
        vscode.l10n.t("{count} bytes (UTF-8 text)", {
          count: formatNumber(result.originalSize),
        }),
      ],
      [vscode.l10n.t("Compression"), vscode.l10n.t("None")],
      ["Base45", vscode.l10n.t("Not used")],
      [vscode.l10n.t("Protocol"), vscode.l10n.t("None (plain text)")],
      [vscode.l10n.t("QR count"), formatNumber(result.qrSvgs.length)],
    ],
    hint:
      result.qrSvgs.length === 1
        ? vscode.l10n.t(
            "Scanning this QR code returns the original text directly.",
          )
        : vscode.l10n.t(
            "Scan in display order and concatenate the results without separators.",
          ),
  };
}

function viewCacheKey(mode: QrDisplayMode, maxQrVersion: number): string {
  return `${mode}:${maxQrVersion}`;
}

function setCachedView(
  cache: Map<string, ViewData>,
  key: string,
  data: ViewData,
): void {
  cache.delete(key);
  cache.set(key, data);
  while (cache.size > MAX_VIEW_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) {
      break;
    }
    cache.delete(oldest);
  }
}

function createHtml(
  webview: vscode.Webview,
  initialMode: QrDisplayMode,
  initialMaxQrVersion: number,
  cache: ReadonlyMap<string, ViewData>,
  supportsPlain: boolean,
): string {
  const nonce = randomBytes(16).toString("base64");
  const initialData: Record<string, ViewData> = {};
  for (const [key, data] of cache) {
    initialData[key] = data;
  }
  const labels = {
    plainMode: vscode.l10n.t(
      "Plain text QR (no QTXT1 protocol, compression, or Base45)",
    ),
    maximumQrVersion: vscode.l10n.t("Maximum QR version"),
    navigation: vscode.l10n.t("QR navigation"),
    first: vscode.l10n.t("First"),
    previous: vscode.l10n.t("Previous"),
    next: vscode.l10n.t("Next"),
    last: vscode.l10n.t("Last"),
    generating: vscode.l10n.t("Generating QR code..."),
    currentQrVersion: vscode.l10n.t("Current QR version"),
    packet: vscode.l10n.t("Packet"),
  };

  return `<!doctype html>
<html lang="${escapeHtml(vscode.env.language)}">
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
    .version-control { display: grid; grid-template-columns: auto minmax(180px, 320px) 2.5rem; align-items: center; gap: 10px; }
    .version-control input { width: 100%; }
    .version-control output { text-align: right; font-variant-numeric: tabular-nums; }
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
<body tabindex="-1">
  <main>
    <h1>QR Text Transfer</h1>
    <div class="mode"${supportsPlain ? "" : " hidden"}>
      <input id="plainMode" type="checkbox"${initialMode === "plain" ? " checked" : ""}${supportsPlain ? "" : " disabled"}>
      <label for="plainMode">${escapeHtml(labels.plainMode)}</label>
    </div>
    <div class="version-control">
      <label for="maxQrVersion">${escapeHtml(labels.maximumQrVersion)}</label>
      <input id="maxQrVersion" type="range" min="${MIN_MAX_QR_VERSION}" max="${MAX_MAX_QR_VERSION}" step="1" value="${initialMaxQrVersion}">
      <output id="maxQrVersionValue" for="maxQrVersion">${initialMaxQrVersion}</output>
    </div>
    <div id="controls" class="controls" aria-label="${escapeHtml(labels.navigation)}" hidden>
      <button id="first" type="button">${escapeHtml(labels.first)}</button>
      <button id="previous" type="button">${escapeHtml(labels.previous)}</button>
      <span id="position" aria-live="polite"></span>
      <button id="next" type="button">${escapeHtml(labels.next)}</button>
      <button id="last" type="button">${escapeHtml(labels.last)}</button>
    </div>
    <div class="qr-area">
      <div id="loading" class="loading" hidden>
        <span class="spinner" aria-hidden="true"></span>
        <span>${escapeHtml(labels.generating)}</span>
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
    const labels = ${safeJson(labels)};
    const cacheOrder = Object.keys(cache);
    let mode = ${safeJson(initialMode)};
    let maxQrVersion = ${initialMaxQrVersion};
    let current = 0;
    let latestRequestId = 0;
    let versionDebounce;
    const plainMode = document.getElementById('plainMode');
    const maxQrVersionInput = document.getElementById('maxQrVersion');
    const maxQrVersionValue = document.getElementById('maxQrVersionValue');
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

    function viewCacheKey(targetMode, targetMaxQrVersion) {
      return targetMode + ':' + targetMaxQrVersion;
    }

    function setCachedView(key, data) {
      delete cache[key];
      const existingIndex = cacheOrder.indexOf(key);
      if (existingIndex >= 0) cacheOrder.splice(existingIndex, 1);
      cache[key] = data;
      cacheOrder.push(key);
      while (cacheOrder.length > ${MAX_VIEW_CACHE_ENTRIES}) {
        const activeKey = viewCacheKey(mode, maxQrVersion);
        const oldestIndex = cacheOrder.findIndex(candidate => candidate !== activeKey);
        if (oldestIndex < 0) break;
        const [oldest] = cacheOrder.splice(oldestIndex, 1);
        delete cache[oldest];
      }
    }

    function requestMode(nextMode) {
      mode = nextMode;
      current = 0;
      const requestId = ++latestRequestId;
      const key = viewCacheKey(mode, maxQrVersion);
      const data = cache[key];
      if (data) {
        render(data);
        return;
      }
      showLoading();
      vscode.postMessage({ type: 'generate', mode, maxQrVersion, requestId });
    }

    function applySelectedMaxQrVersion() {
      const selected = Number(maxQrVersionInput.value);
      if (!Number.isInteger(selected) || selected === maxQrVersion) return;
      maxQrVersion = selected;
      requestMode(mode);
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
      const maxVersionTerm = document.createElement('dt');
      maxVersionTerm.textContent = labels.maximumQrVersion + ':';
      const maxVersionDescription = document.createElement('dd');
      maxVersionDescription.textContent = String(data.maxQrVersion);
      stats.append(maxVersionTerm, maxVersionDescription);

      const versionTerm = document.createElement('dt');
      versionTerm.textContent = labels.currentQrVersion + ':';
      const versionDescription = document.createElement('dd');
      versionDescription.textContent = String(data.versions[current]);
      stats.append(versionTerm, versionDescription);
      if (data.images.length > 1) {
        const term = document.createElement('dt');
        term.textContent = labels.packet + ':';
        const description = document.createElement('dd');
        description.textContent = (current + 1) + ' / ' + data.images.length;
        stats.append(term, description);
      }
      stats.hidden = false;
      hint.textContent = data.hint;
      hint.hidden = false;
    }

    plainMode.addEventListener('change', () => {
      clearTimeout(versionDebounce);
      const selected = Number(maxQrVersionInput.value);
      if (Number.isInteger(selected)) maxQrVersion = selected;
      requestMode(plainMode.checked ? 'plain' : 'protocol');
    });
    maxQrVersionInput.addEventListener('input', () => {
      maxQrVersionValue.textContent = maxQrVersionInput.value;
      clearTimeout(versionDebounce);
      versionDebounce = setTimeout(applySelectedMaxQrVersion, 300);
    });
    maxQrVersionInput.addEventListener('change', () => {
      clearTimeout(versionDebounce);
      applySelectedMaxQrVersion();
    });
    first.addEventListener('click', () => { current = 0; render(cache[viewCacheKey(mode, maxQrVersion)]); });
    previous.addEventListener('click', () => { if (current > 0) current -= 1; render(cache[viewCacheKey(mode, maxQrVersion)]); });
    next.addEventListener('click', () => { const data = cache[viewCacheKey(mode, maxQrVersion)]; if (current < data.images.length - 1) current += 1; render(data); });
    last.addEventListener('click', () => { const data = cache[viewCacheKey(mode, maxQrVersion)]; current = data.images.length - 1; render(data); });
    document.addEventListener('keydown', (event) => {
      if (event.target === maxQrVersionInput) return;
      const data = cache[viewCacheKey(mode, maxQrVersion)];
      if (!data) return;
      if (event.key === 'ArrowLeft' && current > 0) { current -= 1; render(data); }
      if (event.key === 'ArrowRight' && current < data.images.length - 1) { current += 1; render(data); }
    });
    window.addEventListener('load', () => {
      window.focus();
      document.body.focus({ preventScroll: true });
    }, { once: true });
    window.addEventListener('message', (event) => {
      const message = event.data;
      if (message.type === 'modeReady') {
        const key = viewCacheKey(message.mode, message.maxQrVersion);
        setCachedView(key, message.data);
        if (message.requestId === latestRequestId && message.mode === mode && message.maxQrVersion === maxQrVersion) {
          current = 0;
          render(message.data);
        }
      } else if (message.type === 'modeError' && message.requestId === latestRequestId && message.mode === mode && message.maxQrVersion === maxQrVersion) {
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
    (candidate.mode === "protocol" || candidate.mode === "plain") &&
    Number.isInteger(candidate.maxQrVersion) &&
    candidate.maxQrVersion !== undefined &&
    candidate.maxQrVersion >= MIN_MAX_QR_VERSION &&
    candidate.maxQrVersion <= MAX_MAX_QR_VERSION &&
    Number.isInteger(candidate.requestId) &&
    candidate.requestId !== undefined &&
    candidate.requestId >= 0
  );
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat(vscode.env.language).format(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
