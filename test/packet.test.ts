import assert from "node:assert/strict";
import test from "node:test";

import {
  PACKET_HEADER_LENGTH,
  extractPacketStrings,
  parsePacket,
  serializePacket,
} from "../src/protocol/packet";

const packet = {
  transferId: "7F3A91C2",
  sequence: 1,
  total: 4,
  type: "B" as const,
  checksum: "89ABCDEF",
  data: "BB8 $%*+-./:",
};

test("packet serialization has a fixed-width header and parses", () => {
  const serialized = serializePacket(packet);
  assert.equal(serialized.length, PACKET_HEADER_LENGTH + packet.data.length);
  assert.equal(
    serialized,
    "QTXT1:7F3A91C2:001:004:B:89ABCDEF:BB8 $%*+-./:",
  );
  assert.deepEqual(parsePacket(serialized), packet);
});

test("packet extraction ignores blank and ordinary lines", () => {
  const serialized = serializePacket(packet);
  const input = `Scanner output\n${serialized}\n\nnotes below`;
  assert.deepEqual(extractPacketStrings(input), [serialized]);
});

test("packet parser rejects unsupported versions and invalid fields", () => {
  assert.throws(() => parsePacket("QTXT2:anything"), /Unsupported protocol/);
  assert.throws(
    () => parsePacket("QTXT1:7F3A91C2:000:004:B:89ABCDEF:BB8"),
    /sequence/,
  );
  assert.throws(
    () => parsePacket("QTXT1:7F3A91C2:005:004:B:89ABCDEF:BB8"),
    /sequence cannot exceed/,
  );
  assert.throws(() => extractPacketStrings("QTXT9:data"), /Unsupported protocol/);
  assert.throws(() => extractPacketStrings("QRT1:legacy"), /No QTXT1 packets/);
});
