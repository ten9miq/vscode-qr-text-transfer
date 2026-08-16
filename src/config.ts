export const DEFAULT_MAX_PACKET_LENGTH = 2000;
export const DEFAULT_MAX_QR_VERSION = 30;
export const DEFAULT_BROTLI_QUALITY = 11;
export const DEFAULT_ERROR_CORRECTION_LEVEL = "L" as const;

export type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

export interface TransferOptions {
  readonly maxPacketLength: number;
  readonly brotliQuality: number;
}
