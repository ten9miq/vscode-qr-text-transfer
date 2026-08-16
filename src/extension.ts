import * as vscode from "vscode";

import {
  DEFAULT_BROTLI_QUALITY,
  DEFAULT_ERROR_CORRECTION_LEVEL,
  DEFAULT_MAX_QR_VERSION,
  type ErrorCorrectionLevel,
} from "./config";
import { decodeTransfer, encodeTransfer } from "./protocol/transfer";
import {
  generatePlainTextQrSvgs,
  generateQrSvg,
  maximumQrAlphanumericLength,
} from "./qr/generator";
import {
  showEncodeView,
  type PlainQrResult,
  type ProtocolQrResult,
  type QrDisplayMode,
} from "./webview/encodeView";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "qrTextTransfer.encodeSelection",
      () => encodeSelection("protocol"),
    ),
    vscode.commands.registerCommand(
      "qrTextTransfer.encodeSelectionPlain",
      () => encodeSelection("plain"),
    ),
    vscode.commands.registerCommand(
      "qrTextTransfer.decodeSelection",
      decodeSelection,
    ),
  );
}

export function deactivate(): void {}

async function encodeSelection(initialMode: QrDisplayMode): Promise<void> {
  try {
    const text = await getTextToEncode();
    if (text === undefined) {
      return;
    }

    const configuration = vscode.workspace.getConfiguration("qrTextTransfer");
    const errorCorrectionLevel = configuration.get<ErrorCorrectionLevel>(
      "errorCorrectionLevel",
      DEFAULT_ERROR_CORRECTION_LEVEL,
    );
    const getMaxQrVersion = (): number =>
      configuration.get<number>("maxQrVersion", DEFAULT_MAX_QR_VERSION);

    const generateProtocol = async (
      maxQrVersion: number,
    ): Promise<ProtocolQrResult> => {
      const maxPacketLength = maximumQrAlphanumericLength(
        maxQrVersion,
        errorCorrectionLevel,
      );
      const brotliQuality = configuration.get<number>(
        "brotliQuality",
        DEFAULT_BROTLI_QUALITY,
      );
      const transfer = encodeTransfer(text, {
        maxPacketLength,
        brotliQuality,
      });
      const qrSvgs = await Promise.all(
        transfer.packets.map((packet) =>
          generateQrSvg(packet, errorCorrectionLevel),
        ),
      );
      return { transfer, qrSvgs };
    };

    const generatePlain = async (
      maxQrVersion: number,
    ): Promise<PlainQrResult> => {
      return {
        originalSize: Buffer.byteLength(text, "utf8"),
        qrSvgs: await generatePlainTextQrSvgs(
          text,
          errorCorrectionLevel,
          maxQrVersion,
        ),
      };
    };

    const initialMaxQrVersion = getMaxQrVersion();
    let initialProtocol: ProtocolQrResult | undefined;
    if (initialMode === "protocol") {
      initialProtocol = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "QR Text Transfer: generating QTXT1 QR codes",
        },
        () => generateProtocol(initialMaxQrVersion),
      );
    }

    showEncodeView({
      initialMode,
      initialMaxQrVersion,
      initialProtocol,
      generateProtocol,
      generatePlain,
    });
  } catch (error) {
    void vscode.window.showErrorMessage(`QR Text Transfer: ${errorMessage(error)}`);
  }
}

async function getTextToEncode(): Promise<string | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("Open a text document before encoding.");
    return undefined;
  }

  let text = editor.document.getText(editor.selection);
  if (editor.selection.isEmpty) {
    const choice = await vscode.window.showWarningMessage(
      "No text is selected. Encode the entire document?",
      { modal: true },
      "Encode Entire Document",
    );
    if (choice !== "Encode Entire Document") {
      return undefined;
    }
    text = editor.document.getText();
  }
  if (text.length === 0) {
    void vscode.window.showWarningMessage("There is no text to encode.");
    return undefined;
  }
  return text;
}

async function decodeSelection(): Promise<void> {
  try {
    const editor = vscode.window.activeTextEditor;
    let input: string | undefined;

    if (editor && !editor.selection.isEmpty) {
      input = editor.document.getText(editor.selection);
    } else {
      const items: Array<vscode.QuickPickItem & { source: "clipboard" | "document" }> = [
        {
          label: "$(clippy) Decode from Clipboard",
          description: "Read QTXT1 packets from the clipboard",
          source: "clipboard",
        },
      ];
      if (editor) {
        items.push({
          label: "$(file) Decode Entire Document",
          description: "Read QTXT1 packets from the active document",
          source: "document",
        });
      }
      const choice = await vscode.window.showQuickPick(items, {
        placeHolder: "Choose where to read QR packet text from",
      });
      if (!choice) {
        return;
      }
      input =
        choice.source === "clipboard"
          ? await vscode.env.clipboard.readText()
          : editor!.document.getText();
    }

    const decoded = decodeTransfer(input);
    const document = await vscode.workspace.openTextDocument({ content: decoded });
    await vscode.window.showTextDocument(document, { preview: false });
  } catch (error) {
    void vscode.window.showErrorMessage(`QR Text Transfer: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
