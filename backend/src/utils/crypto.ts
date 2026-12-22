import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';

/** token ของ session: สุ่ม 32 byte ส่งให้ client ครั้งเดียว ใน DB เก็บเฉพาะ SHA256 */
export function newSessionToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

const ARGON2_OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    // hash เสียหรือรูปแบบไม่รองรับ ถือว่าไม่ผ่าน
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** ใช้เมื่อไม่พบผู้ใช้ เพื่อให้เวลาตอบใกล้เคียงกับกรณีรหัสผ่านผิด (กันเดาว่ามี username นี้ไหม) */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  await verifyPassword(await dummyHash, password);
}
