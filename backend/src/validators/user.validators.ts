import { z } from 'zod';
import { ROLES } from '../domain/roles.js';
import { refId, text } from './common.js';

/** UserRequest ใน frontend/src/types/api.ts (หน้าเว็บจำกัด username 3–30 ตัว) */
export const userBody = z.object({
  username: z
    .string({ error: 'กรุณาระบุ Username' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,30}$/, 'Username ใช้ตัวอักษรอังกฤษ ตัวเลข . _ - ยาว 3–30 ตัว'),
  fullName: text('ชื่อ', 200),
  email: z.string({ error: 'กรุณาระบุอีเมล' }).trim().max(200).pipe(z.email('รูปแบบอีเมลไม่ถูกต้อง')),
  department: text('แผนก', 100),
  role: z.enum(ROLES, { error: 'Role ไม่ถูกต้อง' }),
});

export const userStatusBody = z.object({ active: z.boolean({ error: 'ต้องระบุ active เป็น true หรือ false' }) });

export const userIdParams = z.object({ id: refId('USR') });
