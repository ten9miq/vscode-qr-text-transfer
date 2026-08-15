import assert from "node:assert/strict";
import test from "node:test";

import {
  BASE45_ALPHABET,
  decodeBase45,
  encodeBase45,
} from "../src/codec/base45";

test("Base45 matches RFC 9285 examples", () => {
  const examples = [
    ["AB", "BB8"],
    ["Hello!!", "%69 VD92EX0"],
    ["base-45", "UJCLQE7W581"],
    ["ietf!", "QED8WEX0"],
  ] as const;

  for (const [plain, encoded] of examples) {
    assert.equal(encodeBase45(Buffer.from(plain, "utf8")), encoded);
    assert.equal(decodeBase45(encoded).toString("utf8"), plain);
  }
});

test("Base45 round-trips every byte value", () => {
  const input = Buffer.from(Array.from({ length: 256 }, (_, index) => index));
  const encoded = encodeBase45(input);
  assert.deepEqual(decodeBase45(encoded), input);
  assert.ok(Array.from(encoded).every((character) => BASE45_ALPHABET.includes(character)));
});

test("Base45 handles empty input", () => {
  assert.equal(encodeBase45(Buffer.alloc(0)), "");
  assert.deepEqual(decodeBase45(""), Buffer.alloc(0));
});

test("Base45 rejects invalid characters, lengths, and overflow groups", () => {
  assert.throws(() => decodeBase45("A"), /length/);
  assert.throws(() => decodeBase45("aa"), /character/);
  assert.throws(() => decodeBase45(":::"), /three-character group/);
  assert.throws(() => decodeBase45("::"), /two-character group/);
});
