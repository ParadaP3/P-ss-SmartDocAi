import { randomInt } from 'node:crypto';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * นโยบายรหัสผ่าน: 10–128 ตัว มีทั้งตัวอักษรและตัวเลข และไม่มี username อยู่ในรหัสผ่าน
 * คืนข้อความภาษาไทยของข้อแรกที่ไม่ผ่าน หรือ null ถ้าผ่าน
 */
export function passwordPolicyError(password: string, username: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `รหัสผ่านต้องมีอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร`;
  if (password.length > PASSWORD_MAX_LENGTH) return `รหัสผ่านต้องไม่เกิน ${PASSWORD_MAX_LENGTH} ตัวอักษร`;
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข';
  if (username && password.toLowerCase().includes(username.toLowerCase())) return 'รหัสผ่านต้องไม่มีชื่อผู้ใช้อยู่ในนั้น';
  return null;
}

// ตัดตัวที่สับสนง่าย (0/O, 1/l/I)
const LETTERS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALPHABET = LETTERS + DIGITS;

/** รหัสผ่านชั่วคราว 16 ตัว สุ่มด้วย crypto ผ่านนโยบายเสมอ */
export function generateTemporaryPassword(length = 16): string {
  for (;;) {
    let out = '';
    for (let i = 0; i < length; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
    if (/[a-zA-Z]/.test(out) && /\d/.test(out)) return out;
  }
}
