import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";

import { decodeFileEnvelope, encodeFileEnvelope } from "../src/protocol/file";
import { decodeQrTransfer, decodeTransfer, encodeFileTransfer, encodeTransfer } from "../src/protocol/transfer";
import { generateQrSvg, maximumQrAlphanumericLength, qrVersionFromSvg } from "../src/qr/generator";

const samples = [
  { name: "資料 🧪.pdf", data: Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "ascii") },
  { name: "empty.zip", data: Buffer.concat([Buffer.from("504b0506", "hex"), Buffer.alloc(18)]) },
  { name: "all-bytes.bin", data: Buffer.from(Array.from({ length: 256 }, (_, i) => i)) },
  { name: "empty.dat", data: Buffer.alloc(0) },
  { name: "no-extension", data: Buffer.from([0xff, 0xfe, 0, 1, 0, 0x80]) },
  { name: "archive.tar.gz", data: randomBytes(4096) },
];

for (const sample of samples) {
  test(`QTXT2 preserves name and exact bytes: ${sample.name}`, () => {
    const encoded = encodeFileTransfer(sample.name, sample.data, { maxPacketLength: 120, brotliQuality: 0 });
    assert.equal(encoded.protocolVersion, "QTXT2");
    assert.equal(encoded.originalSize, sample.data.length);
    assert.ok(encoded.packets.every((p) => p.startsWith("QTXT2:") && p.length <= 120));
    const input = [encoded.packets[0], ...encoded.packets].reverse().join("\r\n");
    const decoded = decodeQrTransfer(`Scanned packets\n${input}\nEnd`);
    assert.equal(decoded.kind, "file");
    if (decoded.kind !== "file") assert.fail("Expected a file");
    assert.equal(decoded.name, sample.name);
    assert.deepEqual(decoded.data, sample.data);
    assert.throws(() => decodeTransfer(encoded.packets), /contains a file/);
  });
}

test("QTXT2 supports both raw and Brotli payloads", () => {
  const raw = encodeFileTransfer("random.bin", randomBytes(4096), { brotliQuality: 0 });
  const compressed = encodeFileTransfer("zeros.bin", Buffer.alloc(4096));
  assert.equal(raw.compressionType, "N");
  assert.equal(compressed.compressionType, "B");
  const decoded = decodeQrTransfer(compressed.packets);
  assert.equal(decoded.kind, "file");
  if (decoded.kind === "file") assert.deepEqual(decoded.data, Buffer.alloc(4096));
});

test("QTXT1 existing wire fixture and text encoding stay compatible", () => {
  assert.equal(decodeTransfer("QTXT1:42BF2FDB:001:001:N:30694C07:BB8"), "AB");
  assert.deepEqual(decodeQrTransfer(encodeTransfer("日本語\n🧪").packets), { kind: "text", text: "日本語\n🧪" });
});

test("mixed versions and unknown versions cannot be silently ignored", () => {
  const packets = encodeFileTransfer("data.bin", randomBytes(500), { maxPacketLength: 100, brotliQuality: 0 }).packets;
  assert.throws(() => decodeQrTransfer([packets[0].replace("QTXT2:", "QTXT1:"), ...packets.slice(1)]), /different protocol versions/);
  assert.throws(() => decodeQrTransfer(`${packets.join("\n")}\nQTXT9:data`), /Unsupported protocol/);
});

test("QTXT2 rejects missing, conflicting, corrupted and oversized transfers", () => {
  const packets = encodeFileTransfer("data.bin", randomBytes(500), { maxPacketLength: 100, brotliQuality: 0 }).packets;
  assert.throws(() => decodeQrTransfer(packets.slice(1)), /Missing: 1/);
  const corrupted = `${packets[0].slice(0, -1)}${packets[0].endsWith("0") ? "1" : "0"}`;
  assert.throws(() => decodeQrTransfer([packets[0], corrupted, ...packets.slice(1)]), /duplicated with different data/);
  assert.throws(() => decodeQrTransfer([corrupted, ...packets.slice(1)]), /Checksum mismatch/);
  assert.throws(() => encodeFileTransfer("large.bin", randomBytes(2000), { maxPacketLength: 36, brotliQuality: 0 }), /limit is 999/);
});

test("file metadata rejects paths, device names and invalid portable basenames", () => {
  for (const name of ["", ".", "..", "../a.pdf", "a/b.zip", "a\\b.zip", "C:evil", "bad\u0000.pdf", "NUL.txt", "com1.zip", "a.", "a ", "a?.pdf"]) {
    assert.throws(() => encodeFileEnvelope(name, Buffer.alloc(0)), /file name/);
    assert.throws(() => decodeFileEnvelope(envelope({ name, size: 0 })), /file name/);
  }
});

test("file metadata length, UTF-8, JSON, types and declared size are checked", () => {
  for (const bytes of [Buffer.alloc(0), Buffer.alloc(4), Buffer.from([0, 1, 0, 1]), Buffer.from([0, 0, 0, 5, 0xff])]) {
    assert.throws(() => decodeFileEnvelope(bytes), /metadata/);
  }
  for (const metadata of [null, [], {}, { name: 1, size: 0 }, { name: "a", size: -1 }, { name: "a", size: 0.5 }]) {
    assert.throws(() => decodeFileEnvelope(envelope(metadata)), /metadata/);
  }
  assert.throws(() => decodeFileEnvelope(Buffer.from([0, 0, 0, 1, 0xff])), /metadata/);
  assert.throws(() => decodeFileEnvelope(Buffer.from([0, 0, 0, 1, 0x7b])), /metadata/);
  assert.throws(() => decodeFileEnvelope(envelope({ name: "a", size: 1 })), /size does not match/);
});

test("QTXT2 QR generation respects the selected maximum version", async () => {
  const maxQrVersion = 8;
  const encoded = encodeFileTransfer("sample.bin", randomBytes(500), {
    maxPacketLength: maximumQrAlphanumericLength(maxQrVersion, "L"), brotliQuality: 0,
  });
  for (const packet of encoded.packets) {
    assert.ok(qrVersionFromSvg(await generateQrSvg(packet, "L")) <= maxQrVersion);
  }
});

function envelope(metadata: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(metadata));
  const header = Buffer.alloc(4);
  header.writeUInt32BE(json.length);
  return Buffer.concat([header, json]);
}
