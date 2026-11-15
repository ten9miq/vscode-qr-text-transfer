import { BASE45_ALPHABET } from "../codec/base45";
import type { CompressionType } from "../codec/compression";

const PROTOCOL_FAMILY = "QTXT";

export const PROTOCOL_VERSION = `${PROTOCOL_FAMILY}1`;
export const FILE_PROTOCOL_VERSION = `${PROTOCOL_FAMILY}2`;
export type ProtocolVersion = typeof PROTOCOL_VERSION | typeof FILE_PROTOCOL_VERSION;
export const PACKET_HEADER_LENGTH = 34;
export const MAX_PACKET_COUNT = 999;

export interface Packet {
  readonly protocolVersion: ProtocolVersion;
  readonly transferId: string;
  readonly sequence: number;
  readonly total: number;
  readonly type: CompressionType;
  readonly checksum: string;
  readonly data: string;
}

const DATA_PATTERN = escapeForCharacterClass(BASE45_ALPHABET);
const PACKET_PATTERN = new RegExp(
  `^QTXT[12]:([0-9A-F]{8}):([0-9]{3}):([0-9]{3}):([BN]):([0-9A-F]{8}):([${DATA_PATTERN}]+)$`,
);

export function serializePacket(packet: Packet): string {
  validatePacketFields(packet);
  const serialized = [
    packet.protocolVersion,
    packet.transferId,
    formatNumber(packet.sequence),
    formatNumber(packet.total),
    packet.type,
    packet.checksum,
    packet.data,
  ].join(":");

  if (serialized.length !== PACKET_HEADER_LENGTH + packet.data.length) {
    throw new Error("Internal packet length calculation failed.");
  }
  return serialized;
}

export function parsePacket(input: string): Packet {
  const versionMatch = /^QTXT([0-9]+):/.exec(input);
  if (versionMatch && versionMatch[0] !== `${PROTOCOL_VERSION}:` && versionMatch[0] !== `${FILE_PROTOCOL_VERSION}:`) {
    throw new Error(`Unsupported protocol version: ${PROTOCOL_FAMILY}${versionMatch[1]}.`);
  }

  const match = PACKET_PATTERN.exec(input);
  if (!match) {
    throw new Error("Invalid QTXT1/QTXT2 packet format.");
  }

  const packet: Packet = {
    protocolVersion: versionMatch![0].slice(0, -1) as ProtocolVersion,
    transferId: match[1],
    sequence: Number.parseInt(match[2], 10),
    total: Number.parseInt(match[3], 10),
    type: match[4] as CompressionType,
    checksum: match[5],
    data: match[6],
  };
  validatePacketFields(packet);
  return packet;
}

export function extractPacketStrings(input: string): string[] {
  const packets: string[] = [];
  for (const line of input.split(/\r?\n/)) {
    const match = /QTXT[0-9]+:/.exec(line);
    if (match) {
      // Keep unknown versions too, so they cannot disappear from a mixed paste.
      packets.push(line.slice(match.index));
    }
  }

  if (packets.length === 0) {
    throw new Error("No QTXT1/QTXT2 packets found.");
  }
  return packets;
}

function validatePacketFields(packet: Packet): void {
  if (packet.protocolVersion !== PROTOCOL_VERSION && packet.protocolVersion !== FILE_PROTOCOL_VERSION) {
    throw new Error(`Unsupported protocol version: ${packet.protocolVersion}.`);
  }
  if (!/^[0-9A-F]{8}$/.test(packet.transferId)) {
    throw new Error("Transfer ID must be eight uppercase hexadecimal digits.");
  }
  if (!Number.isInteger(packet.sequence) || packet.sequence < 1) {
    throw new Error("Packet sequence must be at least 1.");
  }
  if (!Number.isInteger(packet.total) || packet.total < 1 || packet.total > MAX_PACKET_COUNT) {
    throw new Error(`Packet total must be from 1 to ${MAX_PACKET_COUNT}.`);
  }
  if (packet.sequence > packet.total) {
    throw new Error("Packet sequence cannot exceed packet total.");
  }
  if (packet.type !== "B" && packet.type !== "N") {
    throw new Error("Packet compression type must be B or N.");
  }
  if (!/^[0-9A-F]{8}$/.test(packet.checksum)) {
    throw new Error("Packet checksum must be eight uppercase hexadecimal digits.");
  }
  if (packet.data.length === 0 || Array.from(packet.data).some((character) => !BASE45_ALPHABET.includes(character))) {
    throw new Error("Packet data must contain only Base45 characters.");
  }
}

function formatNumber(value: number): string {
  return value.toString(10).padStart(3, "0");
}

function escapeForCharacterClass(input: string): string {
  return input.replace(/[\\\]\-^]/g, "\\$&");
}
