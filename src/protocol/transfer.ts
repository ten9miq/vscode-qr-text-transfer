import { randomBytes } from "node:crypto";
import { TextDecoder } from "node:util";

import { decodeBase45, encodeBase45 } from "../codec/base45";
import { crc32Hex } from "../codec/checksum";
import { decodePayload, encodePayload } from "../codec/compression";
import {
  DEFAULT_BROTLI_QUALITY,
  DEFAULT_MAX_PACKET_LENGTH,
  type TransferOptions,
} from "../config";
import {
  FILE_PROTOCOL_VERSION,
  MAX_PACKET_COUNT,
  PACKET_HEADER_LENGTH,
  PROTOCOL_VERSION,
  extractPacketStrings,
  parsePacket,
  serializePacket,
  type Packet,
  type ProtocolVersion,
} from "./packet";
import { decodeFileEnvelope, encodeFileEnvelope } from "./file";

export interface EncodedTransfer {
  readonly protocolVersion: ProtocolVersion;
  readonly fileName?: string;
  readonly packets: string[];
  readonly transferId: string;
  readonly compressionType: "B" | "N";
  readonly originalSize: number;
  readonly payloadSize: number;
  readonly base45Size: number;
}

const DEFAULT_OPTIONS: TransferOptions = {
  maxPacketLength: DEFAULT_MAX_PACKET_LENGTH,
  brotliQuality: DEFAULT_BROTLI_QUALITY,
};

export function encodeTransfer(
  text: string,
  options: Partial<TransferOptions> = {},
): EncodedTransfer {
  if (text.length === 0) {
    throw new Error("Cannot encode an empty string.");
  }
  return encodeBytes(Buffer.from(text, "utf8"), PROTOCOL_VERSION, options);
}

export function encodeFileTransfer(
  name: string,
  data: Uint8Array,
  options: Partial<TransferOptions> = {},
): EncodedTransfer {
  const transfer = encodeBytes(encodeFileEnvelope(name, data), FILE_PROTOCOL_VERSION, options);
  return { ...transfer, fileName: name, originalSize: data.byteLength };
}

function encodeBytes(
  source: Buffer,
  protocolVersion: ProtocolVersion,
  options: Partial<TransferOptions>,
): EncodedTransfer {
  const resolved = { ...DEFAULT_OPTIONS, ...options };
  if (!Number.isInteger(resolved.maxPacketLength) || resolved.maxPacketLength <= PACKET_HEADER_LENGTH + 1) {
    throw new Error(`Maximum packet length must be greater than ${PACKET_HEADER_LENGTH + 1}.`);
  }

  const encoded = encodePayload(source, resolved.brotliQuality);
  const maxDataLength = resolved.maxPacketLength - PACKET_HEADER_LENGTH;
  const maxChunkBytes = largestByteCountForBase45Length(maxDataLength);
  if (maxChunkBytes < 1) {
    throw new Error("Maximum packet length leaves no room for payload data.");
  }

  const chunks = splitBuffer(encoded.payload, maxChunkBytes);
  if (chunks.length > MAX_PACKET_COUNT) {
    throw new Error(`Transfer requires ${chunks.length} packets; the limit is ${MAX_PACKET_COUNT}.`);
  }

  const transferId = randomBytes(4).toString("hex").toUpperCase();
  const checksum = crc32Hex(encoded.payload);
  const packets = chunks.map((chunk, index) =>
    serializePacket({
      protocolVersion,
      transferId,
      sequence: index + 1,
      total: chunks.length,
      type: encoded.type,
      checksum,
      data: encodeBase45(chunk),
    }),
  );

  return {
    protocolVersion,
    packets,
    transferId,
    compressionType: encoded.type,
    originalSize: encoded.originalSize,
    payloadSize: encoded.payload.length,
    base45Size: packets.reduce(
      (sum, packet) => sum + packet.length - PACKET_HEADER_LENGTH,
      0,
    ),
  };
}

export type DecodedTransfer =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "file"; readonly name: string; readonly data: Buffer };

// Preserve the text-only API for existing callers; files require an explicit save flow.
export function decodeTransfer(input: string | readonly string[]): string {
  const decoded = decodeQrTransfer(input);
  if (decoded.kind !== "text") {
    throw new Error("QTXT2 contains a file; use file decoding.");
  }
  return decoded.text;
}

export function decodeQrTransfer(input: string | readonly string[]): DecodedTransfer {
  const rawPackets =
    typeof input === "string" ? extractPacketStrings(input) : [...input];
  if (rawPackets.length === 0) {
    throw new Error("No QTXT1/QTXT2 packets found.");
  }

  const packets = rawPackets.map((raw) => parsePacket(raw));
  const reference = packets[0];
  validateConsistentMetadata(packets, reference);

  const bySequence = new Map<number, Packet>();
  for (const packet of packets) {
    const existing = bySequence.get(packet.sequence);
    if (existing && existing.data !== packet.data) {
      throw new Error(`Packet ${packet.sequence} is duplicated with different data.`);
    }
    bySequence.set(packet.sequence, packet);
  }

  const missing = Array.from(
    { length: reference.total },
    (_, index) => index + 1,
  ).filter((sequence) => !bySequence.has(sequence));
  if (missing.length > 0) {
    throw new Error(
      `${bySequence.size} / ${reference.total} packets found. Missing: ${missing.join(", ")}`,
    );
  }

  let payload: Buffer;
  try {
    payload = Buffer.concat(
      Array.from({ length: reference.total }, (_, index) =>
        decodeBase45(bySequence.get(index + 1)!.data),
      ),
    );
  } catch (error) {
    throw new Error(`Base45 decode error: ${errorMessage(error)}`);
  }

  const actualChecksum = crc32Hex(payload);
  if (actualChecksum !== reference.checksum) {
    throw new Error(
      `Checksum mismatch: expected ${reference.checksum}, got ${actualChecksum}.`,
    );
  }

  let decoded: Buffer;
  try {
    decoded = decodePayload(payload, reference.type);
  } catch (error) {
    throw new Error(`Brotli decompression error: ${errorMessage(error)}`);
  }

  if (reference.protocolVersion === FILE_PROTOCOL_VERSION) {
    return { kind: "file", ...decodeFileEnvelope(decoded) };
  }
  try {
    return { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(decoded) };
  } catch (error) {
    throw new Error(`UTF-8 decode error: ${errorMessage(error)}`);
  }
}

function validateConsistentMetadata(
  packets: readonly Packet[],
  reference: Packet,
): void {
  for (const packet of packets.slice(1)) {
    if (packet.protocolVersion !== reference.protocolVersion) {
      throw new Error("Packets from different protocol versions are mixed.");
    }
    if (packet.transferId !== reference.transferId) {
      throw new Error("Packets from different transfer IDs are mixed.");
    }
    if (packet.total !== reference.total) {
      throw new Error("Packet TOTAL values do not match.");
    }
    if (packet.type !== reference.type) {
      throw new Error("Packet compression TYPE values do not match.");
    }
    if (packet.checksum !== reference.checksum) {
      throw new Error("Packet checksum values do not match.");
    }
  }
}

function largestByteCountForBase45Length(maxLength: number): number {
  let byteCount = Math.floor((maxLength * 2) / 3);
  while (base45EncodedLength(byteCount) > maxLength) {
    byteCount -= 1;
  }
  return byteCount;
}

function base45EncodedLength(byteCount: number): number {
  return Math.floor(byteCount / 2) * 3 + (byteCount % 2 === 0 ? 0 : 2);
}

function splitBuffer(input: Buffer, chunkSize: number): Buffer[] {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < input.length; offset += chunkSize) {
    chunks.push(input.subarray(offset, Math.min(offset + chunkSize, input.length)));
  }
  return chunks;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
