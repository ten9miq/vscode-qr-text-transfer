import QRCode from "qrcode";

import type { ErrorCorrectionLevel } from "../config";

export async function generateQrSvg(
  packet: string,
  errorCorrectionLevel: ErrorCorrectionLevel,
): Promise<string> {
  return QRCode.toString(
    [{ data: packet, mode: "alphanumeric" }],
    {
      type: "svg",
      errorCorrectionLevel,
      margin: 4,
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
  maxChunkLength: number,
): Promise<string[]> {
  const chunks = splitPlainTextIntoQrChunks(
    text,
    errorCorrectionLevel,
    maxChunkLength,
  );
  const qrSvgs: string[] = [];

  for (const chunk of chunks) {
    qrSvgs.push(
      await QRCode.toString(chunk, {
        type: "svg",
        errorCorrectionLevel,
        margin: 4,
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
  maxChunkLength: number,
): string[] {
  if (!Number.isInteger(maxChunkLength) || maxChunkLength < 1) {
    throw new Error("Maximum plain-text chunk length must be a positive integer.");
  }

  const characters = Array.from(text);
  const chunks: string[] = [];
  let offset = 0;
  let reusableMaxLength = maxChunkLength;

  while (offset < characters.length) {
    const candidateLength = Math.min(
      reusableMaxLength,
      characters.length - offset,
    );
    let length = candidateLength;
    let chunk = characters.slice(offset, offset + length).join("");

    if (!fitsInQrCode(chunk, errorCorrectionLevel)) {
      length = maximumFittingPrefixLength(
        characters,
        offset,
        candidateLength - 1,
        errorCorrectionLevel,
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
): number {
  let lower = 1;
  let upper = upperBound;
  let best = 0;

  while (lower <= upper) {
    const middle = Math.floor((lower + upper) / 2);
    const candidate = characters.slice(offset, offset + middle).join("");
    if (fitsInQrCode(candidate, errorCorrectionLevel)) {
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
): boolean {
  try {
    QRCode.create(text, { errorCorrectionLevel });
    return true;
  } catch {
    return false;
  }
}
