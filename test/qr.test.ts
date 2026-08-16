import assert from "node:assert/strict";
import test from "node:test";

import QRCode from "qrcode";

import { encodeTransfer } from "../src/protocol/transfer";
import {
  generatePlainTextQrSvgs,
  generateQrSvg,
  maximumQrAlphanumericLength,
  qrVersionFromSvg,
  splitPlainTextIntoQrChunks,
} from "../src/qr/generator";

test("QR generator returns SVG using an encoded packet", async () => {
  const transfer = encodeTransfer("QR generation 日本語 test");
  const svg = await generateQrSvg(transfer.packets[0], "L");
  assert.match(svg, /^<svg[^>]+>/);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.equal(qrVersionFromSvg(svg), 3);
});

test("plain QR generator accepts UTF-8 text without a QTXT1 packet", async () => {
  const qrSvgs = await generatePlainTextQrSvgs("日本語とemoji 🚀", "L", 30);
  assert.equal(qrSvgs.length, 1);
  assert.match(qrSvgs[0], /^<svg[^>]+>/);
  assert.match(qrSvgs[0], /shape-rendering="crispEdges"/);
});

test("plain QR generator splits text that cannot fit in one QR code", async () => {
  const text = `${"A".repeat(4_999)}🚀`;
  const chunks = splitPlainTextIntoQrChunks(text, "L", 30);
  assert.equal(chunks.length, 2);
  assert.equal(chunks.join(""), text);
  const qrSvgs = await generatePlainTextQrSvgs(text, "L", 30);
  assert.equal(qrSvgs.length, 2);
  for (const svg of qrSvgs) {
    assert.match(svg, /^<svg[^>]+>/);
    assert.ok(qrVersionFromSvg(svg) <= 30);
  }
});

test("QR version is read from the generated SVG module count", () => {
  assert.equal(qrVersionFromSvg('<svg viewBox="0 0 145 145"></svg>'), 30);
  assert.throws(
    () => qrVersionFromSvg('<svg viewBox="0 0 144 145"></svg>'),
    /invalid viewBox/,
  );
});

test("plain QR chunks do not exceed the configured maximum version", () => {
  const text = `${"A".repeat(2_500)}🚀`;
  const chunks = splitPlainTextIntoQrChunks(text, "L", 20);

  assert.ok(chunks.length > 1);
  assert.ok(
    chunks.every(
      (chunk) => QRCode.create(chunk, { errorCorrectionLevel: "L" }).version <= 20,
    ),
  );
  assert.equal(chunks.join(""), text);
});

test("plain QR chunks reuse a fitting length within the maximum version", async () => {
  const text = "日".repeat(1_000);
  const chunks = splitPlainTextIntoQrChunks(text, "H", 20);

  assert.ok(chunks.length > 1);
  assert.ok(
    chunks.every(
      (chunk) => QRCode.create(chunk, { errorCorrectionLevel: "H" }).version <= 20,
    ),
  );
  assert.equal(chunks.join(""), text);

  const qrSvgs = await generatePlainTextQrSvgs(text, "H", 20);
  assert.equal(qrSvgs.length, chunks.length);
});

test("maximum QR version must be an integer from 1 to 40", () => {
  assert.throws(
    () => splitPlainTextIntoQrChunks("text", "L", 0),
    /integer from 1 to 40/,
  );
  assert.throws(
    () => splitPlainTextIntoQrChunks("text", "L", 1.5),
    /integer from 1 to 40/,
  );
  assert.throws(
    () => splitPlainTextIntoQrChunks("text", "L", 41),
    /integer from 1 to 40/,
  );
});

test("QTXT1 packet capacity is derived from maximum QR version", () => {
  const maxLength = maximumQrAlphanumericLength(30, "L");
  assert.equal(maxLength, 2_520);
  assert.equal(
    QRCode.create(
      [{ data: "A".repeat(maxLength), mode: "alphanumeric" }],
      { errorCorrectionLevel: "L" },
    ).version,
    30,
  );
  assert.throws(() =>
    QRCode.create(
      [{ data: "A".repeat(maxLength + 1), mode: "alphanumeric" }],
      { errorCorrectionLevel: "L", version: 30 },
    ),
  );
});
