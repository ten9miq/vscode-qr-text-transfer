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
