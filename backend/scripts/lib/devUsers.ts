import sql from 'mssql';
import { passwordPolicyError } from '../../src/domain/password.js';
import type { Role } from '../../src/domain/roles.js';
import { insertAudit } from '../../src/repositories/audit.repository.js';
import { nextUserNo } from '../../src/repositories/counter.repository.js';
import { findUserByUsername, insertUser, setUserPassword } from '../../src/repositories/user.repository.js';
import { hashPassword } from '../../src/utils/crypto.js';

/** ผู้ใช้ dev 1 คนต่อ role (ชื่อตาม mock ของ Frontend) รหัสผ่านอ่านจาก .env เท่านั้น */
export const DEV_USERS: { role: Role; username: string; fullName: string; email: string; department: string; envKey: string }[] = [
  { role: 'SALES', username: 'sales', fullName: 'สมชาย ขายดี', email: 'sales@example.com', department: 'Sales', envKey: 'SEED_SALES_PASSWORD' },
  { role: 'REVIEWER', username: 'reviewer', fullName: 'สุดา ตรวจละเอียด', email: 'reviewer@example.com', department: 'Sales Admin', envKey: 'SEED_REVIEWER_PASSWORD' },
  { role: 'APPROVER', username: 'approver', fullName: 'ประเสริฐ อนุมัติไว', email: 'approver@example.com', department: 'Sales Management', envKey: 'SEED_APPROVER_PASSWORD' },
  { role: 'ADMIN', username: 'admin', fullName: 'ผู้ดูแล ระบบ', email: 'admin@example.com', department: 'IT', envKey: 'SEED_ADMIN_PASSWORD' },
];

/**
 * สร้างหรืออัปเดตผู้ใช้ dev (ใช้ใน transaction ของ seed)
 * - ไม่มีผู้ใช้: สร้างใหม่พร้อม role และรหัสผ่านจาก .env (ไม่บังคับเปลี่ยนรหัสผ่าน)
 * - มีอยู่แล้ว: ไม่แตะรหัสผ่าน role หรือสถานะ (ผู้ใช้อาจเปลี่ยนรหัสผ่านไปแล้ว)
 *   ยกเว้นยังไม่มีรหัสผ่านเลย จึงตั้งจาก .env ให้
 *   ต้องการกลับไปใช้รหัสจาก .env: ให้ Admin กด Reset Password แล้วเปลี่ยนเอง หรือลบผู้ใช้นั้นก่อนรัน seed
 * ไม่พิมพ์รหัสผ่านออกหน้าจอ
 */
export async function seedDevUsers(tx: sql.Transaction, env: NodeJS.ProcessEnv): Promise<string[]> {
  const log: string[] = [];
  for (const u of DEV_USERS) {
    const password = env[u.envKey]?.trim();
    if (!password) {
      log.push(`ข้าม ${u.username}: ยังไม่ได้ตั้ง ${u.envKey}`);
      continue;
    }
    const policy = passwordPolicyError(password, u.username);
    if (policy) throw new Error(`${u.envKey}: ${policy}`);

    const existing = await findUserByUsername(tx, u.username);
    if (!existing) {
      const userNo = await nextUserNo(tx);
      await insertUser(tx, { ...u, userNo, passwordHash: await hashPassword(password), mustChangePassword: false, actor: 'system' });
      await insertAudit(tx, { username: 'system', action: 'USER', result: 'SUCCESS', fieldName: u.username, newValue: `เพิ่มผู้ใช้ dev (${u.role})`, remark: 'npm run seed' });
      log.push(`สร้าง ${u.username} (${u.role}) ${userNo}`);
    } else if (!existing.PasswordHash) {
      await setUserPassword(tx, existing.UserId, await hashPassword(password), false, 'system');
      await insertAudit(tx, { username: 'system', action: 'USER', result: 'SUCCESS', fieldName: `${u.username} password`, newValue: 'ตั้งรหัสผ่านจาก .env (เดิมยังไม่มี)', remark: 'npm run seed' });
      log.push(`ตั้งรหัสผ่าน ${u.username} (เดิมยังไม่มี)`);
    } else {
      log.push(`${u.username} มีอยู่แล้ว ไม่เปลี่ยน (ไม่ทับรหัสผ่านเดิม)`);
    }
  }
  return log;
}
