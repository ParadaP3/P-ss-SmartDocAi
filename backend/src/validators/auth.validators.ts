import { z } from 'zod';
import { PASSWORD_MAX_LENGTH } from '../domain/password.js';

export const loginBody = z.object({
  username: z.string({ error: 'กรุณากรอก Username' }).trim().min(1, 'กรุณากรอก Username').max(50, 'Username หรือ Password ไม่ถูกต้อง'),
  password: z.string({ error: 'กรุณากรอก Password' }).min(1, 'กรุณากรอก Password').max(PASSWORD_MAX_LENGTH, 'Username หรือ Password ไม่ถูกต้อง'),
  remember: z.boolean().optional().default(false),
});

export const changePasswordBody = z.object({
  currentPassword: z.string({ error: 'กรุณากรอกรหัสผ่านปัจจุบัน' }).min(1, 'กรุณากรอกรหัสผ่านปัจจุบัน').max(PASSWORD_MAX_LENGTH),
  newPassword: z.string({ error: 'กรุณากรอกรหัสผ่านใหม่' }).min(1, 'กรุณากรอกรหัสผ่านใหม่').max(PASSWORD_MAX_LENGTH, `รหัสผ่านต้องไม่เกิน ${PASSWORD_MAX_LENGTH} ตัวอักษร`),
});
