export const DEFAULT_MAX_PACKET_LENGTH = 2000;
export const DEFAULT_MAX_QR_VERSION = 30;
export const MIN_MAX_QR_VERSION = 4;
export const MAX_MAX_QR_VERSION = 40;
export const DEFAULT_BROTLI_QUALITY = 11;
export const DEFAULT_ERROR_CORRECTION_LEVEL = "L" as const;

export type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

export interface TransferOptions {
  readonly maxPacketLength: number;
  readonly brotliQuality: number;
}
