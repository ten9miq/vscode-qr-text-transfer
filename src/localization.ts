import * as vscode from "vscode";

const STATIC_ERROR_MESSAGES = new Set([
  "Invalid Base45 length.",
  "Invalid Base45 three-character group.",
  "Invalid Base45 two-character group.",
  "Brotli quality must be an integer from 0 to 11.",
  "Internal packet length calculation failed.",
  "Invalid QTXT1/QTXT2 packet format.",
  "No QTXT1/QTXT2 packets found.",
  "QTXT2 file metadata is too large.",
  "Invalid QTXT2 file metadata.",
  "Invalid QTXT2 file name.",
  "QTXT2 file size does not match metadata.",
  "QTXT2 contains a file; use file decoding.",
  "Packets from different protocol versions are mixed.",
  "Transfer ID must be eight uppercase hexadecimal digits.",
  "Packet sequence must be at least 1.",
  "Packet sequence cannot exceed packet total.",
  "Packet compression type must be B or N.",
  "Packet checksum must be eight uppercase hexadecimal digits.",
  "Packet data must contain only Base45 characters.",
  "Cannot encode an empty string.",
  "Maximum packet length leaves no room for payload data.",
  "Packets from different transfer IDs are mixed.",
  "Packet TOTAL values do not match.",
  "Packet compression TYPE values do not match.",
  "Packet checksum values do not match.",
  "A text character cannot fit in a QR code.",
  "Generated QR SVG has an invalid viewBox.",
  "Generated QR SVG has an invalid module count.",
  "Maximum QR version must be an integer from 1 to 40.",
]);

export function localizeErrorMessage(error: unknown): string {
  return localizeMessage(error instanceof Error ? error.message : String(error));
}

function localizeMessage(message: string): string {
  if (STATIC_ERROR_MESSAGES.has(message)) {
    return vscode.l10n.t(message);
  }

  let match = /^Invalid Base45 character: (.+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t("Invalid Base45 character: {character}.", {
      character: match[1],
    });
  }

  match = /^Unsupported compression type: (.+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t("Unsupported compression type: {type}.", {
      type: match[1],
    });
  }

  match = /^Unsupported protocol version: (.+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t("Unsupported protocol version: {version}.", {
      version: match[1],
    });
  }

  match = /^Packet total must be from 1 to (\d+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t("Packet total must be from 1 to {limit}.", {
      limit: match[1],
    });
  }

  match = /^Maximum packet length must be greater than (\d+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t(
      "Maximum packet length must be greater than {minimum}.",
      { minimum: match[1] },
    );
  }

  match = /^Transfer requires (\d+) packets; the limit is (\d+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t(
      "Transfer requires {required} packets; the limit is {limit}.",
      { required: match[1], limit: match[2] },
    );
  }

  match = /^Packet (\d+) is duplicated with different data\.$/.exec(message);
  if (match) {
    return vscode.l10n.t("Packet {sequence} is duplicated with different data.", {
      sequence: match[1],
    });
  }

  match = /^(\d+) \/ (\d+) packets found\. Missing: (.+)$/.exec(message);
  if (match) {
    return vscode.l10n.t(
      "{found} / {total} packets found. Missing: {missing}",
      { found: match[1], total: match[2], missing: match[3] },
    );
  }

  match = /^Checksum mismatch: expected ([^,]+), got (.+)\.$/.exec(message);
  if (match) {
    return vscode.l10n.t(
      "Checksum mismatch: expected {expected}, got {actual}.",
      { expected: match[1], actual: match[2] },
    );
  }

  match = /^(Base45 decode|Brotli decompression|UTF-8 decode) error: (.+)$/.exec(
    message,
  );
  if (match) {
    const detail = localizeMessage(match[2]);
    if (match[1] === "Base45 decode") {
      return vscode.l10n.t("Base45 decode error: {detail}", { detail });
    }
    if (match[1] === "Brotli decompression") {
      return vscode.l10n.t("Brotli decompression error: {detail}", { detail });
    }
    return vscode.l10n.t("UTF-8 decode error: {detail}", { detail });
  }

  return message;
}
