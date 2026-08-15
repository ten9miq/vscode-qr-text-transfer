const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const REVERSE_ALPHABET = new Map(
  Array.from(ALPHABET, (character, index) => [character, index] as const),
);

export const BASE45_ALPHABET = ALPHABET;

export function encodeBase45(input: Uint8Array): string {
  let output = "";

  for (let index = 0; index < input.length; index += 2) {
    if (index + 1 < input.length) {
      let value = input[index] * 256 + input[index + 1];
      const first = value % 45;
      value = Math.floor(value / 45);
      const second = value % 45;
      const third = Math.floor(value / 45);
      output += ALPHABET[first] + ALPHABET[second] + ALPHABET[third];
    } else {
      const value = input[index];
      output += ALPHABET[value % 45] + ALPHABET[Math.floor(value / 45)];
    }
  }

  return output;
}

export function decodeBase45(input: string): Buffer {
  if (input.length % 3 === 1) {
    throw new Error("Invalid Base45 length.");
  }

  const output: number[] = [];
  let index = 0;
  while (index < input.length) {
    const remaining = input.length - index;
    const groupLength = remaining >= 3 ? 3 : 2;
    const first = valueOf(input[index]);
    const second = valueOf(input[index + 1]);
    const value =
      groupLength === 3
        ? first + second * 45 + valueOf(input[index + 2]) * 45 * 45
        : first + second * 45;

    if (groupLength === 3) {
      if (value > 0xffff) {
        throw new Error("Invalid Base45 three-character group.");
      }
      output.push(Math.floor(value / 256), value % 256);
    } else {
      if (value > 0xff) {
        throw new Error("Invalid Base45 two-character group.");
      }
      output.push(value);
    }

    index += groupLength;
  }

  return Buffer.from(output);
}

function valueOf(character: string): number {
  const value = REVERSE_ALPHABET.get(character);
  if (value === undefined) {
    throw new Error(`Invalid Base45 character: ${JSON.stringify(character)}.`);
  }
  return value;
}
