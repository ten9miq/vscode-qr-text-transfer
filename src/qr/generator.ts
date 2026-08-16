import QRCode from "qrcode";

import type { ErrorCorrectionLevel } from "../config";

const MAX_QR_NUMERIC_CHARACTERS = 7_089;
const MAX_QR_ALPHANUMERIC_CHARACTERS = 4_296;
export const QR_MARGIN_MODULES = 4;

export async function generateQrSvg(
  packet: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
): Promise<string> {
  return QRCode.toString(
    [{ data: packet, mode: "alphanumeric" }],
    {
      type: "svg",
      errorCorrectionLevel,
      margin: QR_MARGIN_MODULES,
      color: {
        dark: "#000000FF",
        light: "#FFFFFFFF",
      },
    },
  );
}

export async function generatePlainTextQrSvgs(
  text: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
  maxQrVersion: number,
): Promise<string[]> {
  const chunks = splitPlainTextIntoQrChunks(
    text,
    errorCorrectionLevel,
    maxQrVersion,
  );
  const qrSvgs: string[] = [];

  for (const chunk of chunks) {
    qrSvgs.push(
      await QRCode.toString(chunk, {
        type: "svg",
        errorCorrectionLevel,
        margin: QR_MARGIN_MODULES,
        color: {
          dark: "#000000FF",
          light: "#FFFFFFFF",
        },
      }),
    );
  }

  return qrSvgs;
}

export function splitPlainTextIntoQrChunks(
  text: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
  maxQrVersion: number,
): string[] {
  validateQrVersion(maxQrVersion);

  const characters = Array.from(text);
  const chunks: string[] = [];
  let offset = 0;
  let reusableMaxLength = Math.min(
    characters.length,
    MAX_QR_NUMERIC_CHARACTERS,
  );

  while (offset < characters.length) {
    const candidateLength = Math.min(
      reusableMaxLength,
      characters.length - offset,
    );
    let length = candidateLength;
    let chunk = characters.slice(offset, offset + length).join("");

    if (!fitsInQrCode(chunk, errorCorrectionLevel, maxQrVersion)) {
      length = maximumFittingPrefixLength(
        characters,
        offset,
        candidateLength - 1,
        errorCorrectionLevel,
        maxQrVersion,
      );
      reusableMaxLength = length;
      chunk = characters.slice(offset, offset + length).join("");
    }

    if (length === 0) {
      throw new Error("A text character cannot fit in a QR code.");
    }

    chunks.push(chunk);
    offset += length;
  }

  return chunks;
}

function maximumFittingPrefixLength(
  characters: readonly string[],
  offset: number,
  upperBound: number,
  errorCorrectionLevel: ErrorCorrectionLevel,
  maxQrVersion: number,
): number {
  let lower = 1;
  let upper = upperBound;
  let best = 0;

  while (lower <= upper) {
    const middle = Math.floor((lower + upper) / 2);
    const candidate = characters.slice(offset, offset + middle).join("");
    if (fitsInQrCode(candidate, errorCorrectionLevel, maxQrVersion)) {
      best = middle;
      lower = middle + 1;
    } else {
      upper = middle - 1;
    }
  }

  return best;
}

function fitsInQrCode(
  text: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
  maxQrVersion: number,
): boolean {
  try {
    QRCode.create(text, {
      errorCorrectionLevel,
      version: maxQrVersion,
    });
    return true;
  } catch {
    return false;
  }
}

export function maximumQrAlphanumericLength(
  maxQrVersion: number,
  errorCorrectionLevel: ErrorCorrectionLevel,
): number {
  validateQrVersion(maxQrVersion);

  let lower = 1;
  let upper = MAX_QR_ALPHANUMERIC_CHARACTERS;
  let best = 0;

  while (lower <= upper) {
    const middle = Math.floor((lower + upper) / 2);
    try {
      QRCode.create(
        [{ data: "A".repeat(middle), mode: "alphanumeric" }],
        {
          errorCorrectionLevel,
          version: maxQrVersion,
        },
      );
      best = middle;
      lower = middle + 1;
    } catch {
      upper = middle - 1;
    }
  }

  return best;
}

export function qrVersionFromSvg(svg: string): number {
  const match = /\bviewBox="0 0 (\d+) (\d+)"/.exec(svg);
  if (!match || match[1] !== match[2]) {
    throw new Error("Generated QR SVG has an invalid viewBox.");
  }

  const modules = Number(match[1]) - QR_MARGIN_MODULES * 2;
  const version = (modules - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 40) {
    throw new Error("Generated QR SVG has an invalid module count.");
  }
  return version;
}

function validateQrVersion(version: number): void {
  if (!Number.isInteger(version) || version < 1 || version > 40) {
    throw new Error("Maximum QR version must be an integer from 1 to 40.");
  }
}
