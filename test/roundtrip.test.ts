import assert from "node:assert/strict";
import test from "node:test";

import { decodeTransfer, encodeTransfer } from "../src/protocol/transfer";

const samples = {
  japanese: "これは日本語を含むQRコード転送テストです。\n改行もそのまま維持します。",
  source: [
    "function hello(name: string): string {",
    "    return `こんにちは、${name}`;",
    "}",
  ].join("\n"),
  json: JSON.stringify(
    { name: "テスト", enabled: true, items: [1, 2, 3] },
    null,
    2,
  ),
  whitespace: "LF line\n\nCRLF line\r\n\ttab\tvalue  \r\ntrailing spaces   ",
  ascii: "The quick brown fox jumps over the lazy dog.",
  japaneseOnly: "日本語だけの文字列です。漢字、ひらがな、カタカナ。",
  emoji: "😀 🧪 👨‍👩‍👧‍👦 𠮷野家",
  veryLongLine: "長い行abc123".repeat(20_000),
} as const;

for (const [name, sample] of Object.entries(samples)) {
  test(`round-trip preserves ${name}`, () => {
    const encoded = encodeTransfer(sample, {
      maxPacketLength: 500,
      brotliQuality: 5,
    });
    const shuffled = [...encoded.packets].reverse();
    assert.equal(decodeTransfer(shuffled), sample);
    assert.ok(encoded.packets.every((packet) => packet.length <= 500));
  });
}

test("100 KB Japanese-mixed text round-trips after packet shuffle", () => {
  const units = ["日本語", "English", "\t", "😀", "\r\n", "{}[]:/-+"];
  let large = "";
  for (let index = 0; Buffer.byteLength(large, "utf8") < 100 * 1024; index += 1) {
    large += `${index.toString(36)}:${units[index % units.length]} `;
  }

  const encoded = encodeTransfer(large, {
    maxPacketLength: 800,
    brotliQuality: 5,
  });
  const shuffled = [...encoded.packets].sort((left, right) =>
    left.slice(14, 17).localeCompare(right.slice(14, 17)) * -1,
  );
  assert.equal(decodeTransfer(shuffled), large);
  assert.ok(Buffer.byteLength(large, "utf8") >= 100 * 1024);
});

test("one character uses raw payload and round-trips", () => {
  const encoded = encodeTransfer("x");
  assert.equal(encoded.compressionType, "N");
  assert.equal(decodeTransfer(encoded.packets), "x");
});

test("empty string is rejected", () => {
  assert.throws(() => encodeTransfer(""), /empty string/);
});

test("identical duplicate packets are accepted", () => {
  const encoded = encodeTransfer("duplicate packet test ".repeat(100), {
    maxPacketLength: 80,
  });
  const withDuplicate = [encoded.packets[0], ...encoded.packets];
  assert.equal(decodeTransfer(withDuplicate), "duplicate packet test ".repeat(100));
});

test("missing packets report count and sequence numbers", () => {
  const encoded = encodeTransfer(createIncompressibleText(1000), {
    maxPacketLength: 100,
    brotliQuality: 0,
  });
  assert.ok(encoded.packets.length >= 5);
  const incomplete = encoded.packets.filter((_, index) => index !== 1 && index !== 3);
  assert.throws(
    () => decodeTransfer(incomplete),
    new RegExp(`${incomplete.length} / ${encoded.packets.length} packets found\\. Missing: 2, 4`),
  );
});

test("different duplicate data is rejected", () => {
  const encoded = encodeTransfer(createIncompressibleText(300), {
    maxPacketLength: 100,
    brotliQuality: 0,
  });
  const changed = replaceDataCharacter(encoded.packets[0]);
  assert.throws(
    () => decodeTransfer([encoded.packets[0], changed, ...encoded.packets.slice(1)]),
    /duplicated with different data/,
  );
});

test("corrupted packet data produces a checksum error", () => {
  const encoded = encodeTransfer("checksum test text");
  const corrupted = replaceDataCharacter(encoded.packets[0]);
  assert.throws(() => decodeTransfer([corrupted]), /Checksum mismatch/);
});

test("mixed transfer IDs are rejected", () => {
  const first = encodeTransfer("first transfer ".repeat(100), { maxPacketLength: 100 });
  const second = encodeTransfer("second transfer ".repeat(100), { maxPacketLength: 100 });
  assert.throws(
    () => decodeTransfer([first.packets[0], second.packets[0]]),
    /different transfer IDs/,
  );
});

test("inconsistent TOTAL and TYPE are rejected", () => {
  const encoded = encodeTransfer(createIncompressibleText(300), {
    maxPacketLength: 100,
    brotliQuality: 0,
  });
  const wrongTotal = encoded.packets[1].replace(
    /^(QTXT1:[0-9A-F]{8}:[0-9]{3}:)[0-9]{3}/,
    `$1${String(encoded.packets.length + 1).padStart(3, "0")}`,
  );
  assert.throws(
    () => decodeTransfer([encoded.packets[0], wrongTotal]),
    /TOTAL values/,
  );

  const currentType = encoded.compressionType;
  const otherType = currentType === "B" ? "N" : "B";
  const wrongType = encoded.packets[1].replace(
    new RegExp(`:${currentType}:([0-9A-F]{8}):`),
    `:${otherType}:$1:`,
  );
  assert.throws(
    () => decodeTransfer([encoded.packets[0], wrongType]),
    /TYPE values/,
  );
});

test("noisy pasted text and blank lines are tolerated", () => {
  const original = createIncompressibleText(500);
  const encoded = encodeTransfer(original, { maxPacketLength: 120, brotliQuality: 0 });
  const pasted = `Scanner results:\n\n${[...encoded.packets].reverse().join("\n\n")}\n\nEnd`;
  assert.equal(decodeTransfer(pasted), original);
});

function replaceDataCharacter(packet: string): string {
  const last = packet.at(-1)!;
  return `${packet.slice(0, -1)}${last === "0" ? "1" : "0"}`;
}

function createIncompressibleText(length: number): string {
  let state = 0x12345678;
  let output = "";
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    output += alphabet[state % alphabet.length];
  }
  return output;
}
