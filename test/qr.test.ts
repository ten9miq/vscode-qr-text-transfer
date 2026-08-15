import assert from "node:assert/strict";
import test from "node:test";

import { encodeTransfer } from "../src/protocol/transfer";
import { generateQrSvg } from "../src/qr/generator";

test("QR generator returns SVG using an encoded packet", async () => {
  const transfer = encodeTransfer("QR generation 日本語 test");
  const svg = await generateQrSvg(transfer.packets[0], "L");
  assert.match(svg, /^<svg[^>]+>/);
  assert.match(svg, /shape-rendering="crispEdges"/);
});
