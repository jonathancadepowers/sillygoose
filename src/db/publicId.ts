import { randomInt } from "node:crypto";

// Short public IDs for URLs like /a/k3f9x2qm. Lowercase letters and digits,
// without the look-alikes (0/o, 1/l/i), so they are easy to read and type.
// 8 characters from 31 symbols is about 850 billion combinations.
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const PUBLIC_ID_LENGTH = 8;

export function newPublicId(): string {
  let id = "";
  for (let i = 0; i < PUBLIC_ID_LENGTH; i++) id += ALPHABET[randomInt(ALPHABET.length)];
  return id;
}
