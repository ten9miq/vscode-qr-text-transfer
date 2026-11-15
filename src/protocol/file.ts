import { TextDecoder } from "node:util";

// QTXT2 source: uint32-BE metadata byte length, UTF-8 JSON {name, size}, file bytes.
const MAX_METADATA_BYTES = 65_536;

export interface DecodedFile {
  readonly name: string;
  readonly data: Buffer;
}

export function encodeFileEnvelope(name: string, data: Uint8Array): Buffer {
  validateFileName(name);
  const metadata = Buffer.from(JSON.stringify({ name, size: data.byteLength }), "utf8");
  if (metadata.length > MAX_METADATA_BYTES) {
    throw new Error("QTXT2 file metadata is too large.");
  }
  const header = Buffer.alloc(4);
  header.writeUInt32BE(metadata.length);
  return Buffer.concat([header, metadata, data]);
}

export function decodeFileEnvelope(source: Buffer): DecodedFile {
  if (source.length < 4) {
    throw new Error("Invalid QTXT2 file metadata.");
  }
  const length = source.readUInt32BE(0);
  if (length === 0 || length > MAX_METADATA_BYTES || length > source.length - 4) {
    throw new Error("Invalid QTXT2 file metadata.");
  }
  let metadata: unknown;
  try {
    metadata = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(source.subarray(4, 4 + length)));
  } catch {
    throw new Error("Invalid QTXT2 file metadata.");
  }
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
    throw new Error("Invalid QTXT2 file metadata.");
  }
  const { name, size } = metadata as { name?: unknown; size?: unknown };
  if (typeof name !== "string" || typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
    throw new Error("Invalid QTXT2 file metadata.");
  }
  validateFileName(name);
  const data = source.subarray(4 + length);
  if (data.length !== size) {
    throw new Error("QTXT2 file size does not match metadata.");
  }
  return { name, data };
}

function validateFileName(name: string): void {
  // Only a portable basename is accepted, never a supplied path or device name.
  if (!name || /[<>:"/\\|?*\u0000-\u001f\u007f]/.test(name) || /[. ]$/.test(name) ||
      /^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)) {
    throw new Error("Invalid QTXT2 file name.");
  }
}
