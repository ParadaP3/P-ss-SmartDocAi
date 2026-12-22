import { describe, expect, it } from 'vitest';
import { generateTemporaryPassword, passwordPolicyError } from '../../src/domain/password.js';
import { hashPassword, hashToken, newSessionToken, verifyPassword } from '../../src/utils/crypto.js';

describe('password policy', () => {
  it.each([
    ['short1', 'อย่างน้อย 10'],
    ['onlyletterspassword', 'ตัวอักษรและตัวเลข'],
    ['12345678901', 'ตัวอักษรและตัวเลข'],
    ['xxsales123xx', 'ชื่อผู้ใช้'],
    ['a1'.repeat(65), 'ไม่เกิน 128'],
  ])('ปฏิเสธ %s', (pw, msg) => {
    expect(passwordPolicyError(pw, 'sales')).toContain(msg);
  });

  it('รับรหัสผ่านที่ผ่านเกณฑ์ (รวมภาษาไทย)', () => {
    expect(passwordPolicyError('Harbor-lamp-42', 'sales')).toBeNull();
    expect(passwordPolicyError('รหัสผ่านยาวพอ2026', 'sales')).toBeNull();
  });

  it('รหัสผ่านชั่วคราวผ่านนโยบายและไม่ซ้ำกัน', () => {
    const set = new Set(Array.from({ length: 50 }, () => generateTemporaryPassword()));
    expect(set.size).toBe(50);
    for (const pw of set) {
      expect(pw).toHaveLength(16);
      expect(passwordPolicyError(pw, 'someone')).toBeNull();
    }
  });
});

describe('crypto', () => {
  it('argon2id hash และ verify', async () => {
    const hash = await hashPassword('Harbor-lamp-42');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'Harbor-lamp-42')).toBe(true);
    expect(await verifyPassword(hash, 'harbor-lamp-42')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });

  it('session token สุ่ม ยาวพอ และเก็บเป็น SHA256', () => {
    const a = newSessionToken();
    const b = newSessionToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toHaveLength(32);
    expect(a.hash.equals(hashToken(a.token))).toBe(true);
  });
});
