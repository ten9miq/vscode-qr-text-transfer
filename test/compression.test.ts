import assert from "node:assert/strict";
import test from "node:test";

import { crc32Hex } from "../src/codec/checksum";
import { decodePayload, encodePayload } from "../src/codec/compression";

test("CRC32 matches the standard check value", () => {
  assert.equal(crc32Hex(Buffer.from("123456789", "ascii")), "CBF43926");
});

test("compression selects Brotli only when smaller", () => {
  const short = Buffer.from("x", "utf8");
  const shortResult = encodePayload(short);
  assert.equal(shortResult.type, "N");
  assert.deepEqual(decodePayload(shortResult.payload, shortResult.type), short);

  const repetitive = Buffer.from("日本語とEnglishを繰り返します。".repeat(1000), "utf8");
  const compressedResult = encodePayload(repetitive);
  assert.equal(compressedResult.type, "B");
  assert.ok(compressedResult.payload.length < repetitive.length);
  assert.deepEqual(
    decodePayload(compressedResult.payload, compressedResult.type),
    repetitive,
  );
});

test("compression validates the quality setting", () => {
  assert.throws(() => encodePayload(Buffer.from("data"), 12), /quality/);
  assert.throws(() => encodePayload(Buffer.from("data"), 1.5), /quality/);
});
