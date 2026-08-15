import assert from "node:assert/strict";
import test from "node:test";

import { encodeTransfer } from "../src/protocol/transfer";
import {
  generatePlainTextQrSvgs,
  generateQrSvg,
  splitPlainTextIntoQrChunks,
} from "../src/qr/generator";

test("QR generator returns SVG using an encoded packet", async () => {
  const transfer = encodeTransfer("QR generation 日本語 test");
  const svg = await generateQrSvg(transfer.packets[0], "L");
  assert.match(svg, /^<svg[^>]+>/);
  assert.match(svg, /shape-rendering="crispEdges"/);
});

test("plain QR generator accepts UTF-8 text without a QTXT1 packet", async () => {
  const qrSvgs = await generatePlainTextQrSvgs("日本語とemoji 🚀", "L", 2_000);
  assert.equal(qrSvgs.length, 1);
  assert.match(qrSvgs[0], /^<svg[^>]+>/);
  assert.match(qrSvgs[0], /shape-rendering="crispEdges"/);
});

test("plain QR generator splits text that cannot fit in one QR code", async () => {
  const text = `${"A".repeat(4_999)}🚀`;
  const chunks = splitPlainTextIntoQrChunks(text, "L", 5_000);
  assert.equal(chunks.length, 2);
  assert.equal(chunks.join(""), text);
  const qrSvgs = await generatePlainTextQrSvgs(text, "L", 5_000);
  assert.equal(qrSvgs.length, 2);
  for (const svg of qrSvgs) {
    assert.match(svg, /^<svg[^>]+>/);
  }
});

test("plain QR chunks obey the configured Unicode code-point limit", () => {
  const text = `${"A".repeat(2_500)}🚀`;
  const chunks = splitPlainTextIntoQrChunks(text, "L", 1_000);

  assert.deepEqual(
    chunks.map((chunk) => Array.from(chunk).length),
    [1_000, 1_000, 501],
  );
  assert.equal(chunks.join(""), text);
});

test("plain QR chunks shrink below the configured limit when capacity requires it", async () => {
  const text = "日".repeat(1_000);
  const chunks = splitPlainTextIntoQrChunks(text, "H", 1_000);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => Array.from(chunk).length <= 1_000));
  assert.equal(chunks.join(""), text);

  const qrSvgs = await generatePlainTextQrSvgs(text, "H", 1_000);
  assert.equal(qrSvgs.length, chunks.length);
});

test("plain QR chunk length must be a positive integer", () => {
  assert.throws(
    () => splitPlainTextIntoQrChunks("text", "L", 0),
    /positive integer/,
  );
  assert.throws(
    () => splitPlainTextIntoQrChunks("text", "L", 1.5),
    /positive integer/,
  );
});
