import {
  brotliCompressSync,
  brotliDecompressSync,
  constants as zlibConstants,
} from "node:zlib";

import { DEFAULT_BROTLI_QUALITY } from "../config";

export type CompressionType = "B" | "N";

export interface EncodedPayload {
  readonly type: CompressionType;
  readonly payload: Buffer;
  readonly originalSize: number;
}

export function encodePayload(
  input: Buffer,
  quality = DEFAULT_BROTLI_QUALITY,
): EncodedPayload {
  if (!Number.isInteger(quality) || quality < 0 || quality > 11) {
    throw new Error("Brotli quality must be an integer from 0 to 11.");
  }

  const compressed = brotliCompressSync(input, {
    params: {
      [zlibConstants.BROTLI_PARAM_QUALITY]: quality,
    },
  });

  if (compressed.length < input.length) {
    return { type: "B", payload: compressed, originalSize: input.length };
  }
  return { type: "N", payload: Buffer.from(input), originalSize: input.length };
}

export function decodePayload(
  payload: Buffer,
  type: CompressionType,
): Buffer {
  if (type === "N") {
    return Buffer.from(payload);
  }
  if (type === "B") {
    return brotliDecompressSync(payload);
  }
  throw new Error(`Unsupported compression type: ${String(type)}.`);
}
