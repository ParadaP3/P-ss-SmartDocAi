import sql from 'mssql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../../src/domain/roles.js';
import { nextUserNo } from '../../src/repositories/counter.repository.js';
import { insertUser } from '../../src/repositories/user.repository.js';
import { UserService } from '../../src/services/user.service.js';
import type { AuthContext } from '../../src/types/express.js';
import { hashPassword } from '../../src/utils/crypto.js';
import { buildTestApp } from '../helpers.js';
import { connectTestPool, loadDbTestConfig, withRollback, type TxDb } from './txDb.js';

/**
 * ทดสอบกับ SQL Server จริงตาม backend/.env (เฉพาะ Database PASS_AI_SO*)
 * ทุก test อยู่ใน transaction แล้ว rollback ผู้ใช้ทดสอบขึ้นต้นด้วย zz_test_
 */
const config = loadDbTestConfig();
let pool: sql.ConnectionPool | undefined;
let skipReason = config ? '' : 'ไม่มี backend/.env';
if (config) {
  try {
    pool = await connectTestPool(config);
  } catch (err) {
    skipReason = (err as Error).message;
  }
}
if (!pool) console.warn(`ข้าม DB test: ${skipReason}`);

const PW = 'Test-pass-2026';
const PREFIX = 'zz_test_';
let pwHash = '';
let before = { users: 0, audits: 0, sessions: 0 };

/**
 * นับเฉพาะแถวที่ test สร้าง (ขึ้นต้น zz_test_) ไม่นับทั้งตาราง
 * เดิมนับ AuditLogs ทั้งตารางและ LastNumber ของ USR ทำให้ล้มเป็นพัก ๆ เมื่อมีโปรแกรมอื่นเขียน Database
 * ระหว่างรัน test (เช่น npm run dev ที่เปิดอยู่มีคน login) ทั้งที่ test เองไม่มีข้อมูลค้าง
 */
async function snapshot(p: sql.ConnectionPool) {
  const r = await p.request().query<{ users: number; audits: number; sessions: number }>(`
SELECT (SELECT COUNT(*) FROM dbo.Users WHERE Username LIKE 'zz[_]test[_]%') AS users,
       (SELECT COUNT(*) FROM dbo.AuditLogs WHERE Username LIKE 'zz[_]test[_]%' OR FieldName LIKE N'zz[_]test[_]%') AS audits,
       (SELECT COUNT(*) FROM dbo.UserSessions s JOIN dbo.Users u ON u.UserId = s.UserId WHERE u.Username LIKE 'zz[_]test[_]%') AS sessions`);
  return r.recordset[0]!;
}

async function addUser(db: TxDb, name: string, role: Role, opts: { password?: string | null; mustChange?: boolean } = {}) {
  const userNo = await nextUserNo(db.tx);
  const userId = await insertUser(db.tx, {
    userNo,
    username: `${PREFIX}${name}`,
    fullName: `ทดสอบ ${name}`,
    email: `${name}@test.local`,
    department: 'Test',
    role,
    passwordHash: opts.password === null ? null : opts.password ? await hashPassword(opts.password) : pwHash,
    mustChangePassword: opts.mustChange ?? false,
    actor: 'test',
  });
  return { userNo, userId, username: `${PREFIX}${name}` };
}

async function setupApp(db: TxDb) {
  const users = {
    admin: await addUser(db, 'admin', 'ADMIN'),
    sales: await addUser(db, 'sales', 'SALES'),
    reviewer: await addUser(db, 'reviewer', 'REVIEWER'),
    approver: await addUser(db, 'approver', 'APPROVER'),
  };
  const app = buildTestApp(async () => true, {}, db);
  return { app, users };
}

type App = Awaited<ReturnType<typeof setupApp>>['app'];

async function login(app: App, username: string, password = PW, remember = false) {
  return request(app).post('/api/auth/login').send({ username, password, remember });
}
async function tokenOf(app: App, username: string, password = PW) {
  const res = await login(app, username, password);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.token as string;
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

async function auditCount(db: TxDb, username: string, action: string, result: string) {
  const r = await db.tx
    .request()
    .input('u', sql.VarChar(50), username)
    .input('a', sql.VarChar(20), action)
    .input('r', sql.VarChar(7), result)
    .query<{ n: number }>('SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE Username = @u AND [Action] = @a AND Result = @r');
  return r.recordset[0]!.n;
}

describe.skipIf(!pool)('DB: login, session และจัดการผู้ใช้ (rollback ทุก test)', { timeout: 30_000 }, () => {
  beforeAll(async () => {
    pwHash = await hashPassword(PW);
    before = await snapshot(pool!);
  });

  afterAll(async () => {
    if (!pool) return;
    // ตรวจนอก transaction: ต้องไม่เหลือข้อมูลจาก test
    const after = await snapshot(pool);
    await pool.close();
    expect(after).toEqual(before);
  });

  it('login สำเร็จ: ได้ token, เก็บเฉพาะ hash, บันทึก Audit และ LastLoginAt', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const res = await login(app, users.sales.username.toUpperCase());
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.data.user).toEqual({
        id: users.sales.userNo,
        username: users.sales.username,
        fullName: 'ทดสอบ sales',
        email: 'sales@test.local',
        role: 'SALES',
        mustChangePassword: false,
      });
      const token = res.body.data.token as string;
      const s = await db.tx
        .request()
        .input('id', sql.BigInt, users.sales.userId)
        .query<{ hex: string; lastLogin: Date | null; minutes: number }>(`
SELECT CONVERT(varchar(64), s.TokenHash, 2) AS hex, u.LastLoginAt AS lastLogin, DATEDIFF(MINUTE, s.CreatedAt, s.ExpiresAt) AS minutes
FROM dbo.UserSessions s JOIN dbo.Users u ON u.UserId = s.UserId WHERE s.UserId = @id`);
      expect(s.recordset).toHaveLength(1);
      expect(s.recordset[0]!.hex).not.toContain(Buffer.from(token).toString('hex').toUpperCase());
      expect(s.recordset[0]!.lastLogin).not.toBeNull();
      expect(s.recordset[0]!.minutes).toBe(60);
      expect(await auditCount(db, users.sales.username, 'LOGIN', 'SUCCESS')).toBe(1);
    });
  });

  it('รหัสผิดและไม่มีผู้ใช้: 401 ข้อความเดียวกัน และบันทึก LOGIN FAILED', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const wrong = await login(app, users.sales.username, 'Wrong-pass-2026');
      const unknown = await login(app, `${PREFIX}nobody`, PW);
      for (const r of [wrong, unknown]) {
        expect(r.status).toBe(401);
        expect(r.body).toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'Username หรือ Password ไม่ถูกต้อง' });
      }
      expect(await auditCount(db, users.sales.username, 'LOGIN', 'FAILED')).toBe(1);
      expect(await auditCount(db, `${PREFIX}nobody`, 'LOGIN', 'FAILED')).toBe(1);
    });
  });

  it('ผิด 5 ครั้งติดกัน: ล็อกบัญชี แม้ครั้งถัดไปรหัสถูกก็เข้าไม่ได้', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      for (let i = 1; i <= 4; i += 1) expect((await login(app, users.sales.username, 'Wrong-pass-2026')).body.code).toBe('INVALID_CREDENTIALS');
      expect((await login(app, users.sales.username, 'Wrong-pass-2026')).body.code).toBe('ACCOUNT_LOCKED');
      const res = await login(app, users.sales.username);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('ACCOUNT_LOCKED');
    });
  });

  it('บัญชีถูกระงับ: รหัสถูกแต่เข้าไม่ได้', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      await db.tx.request().input('id', sql.BigInt, users.sales.userId).query(`UPDATE dbo.Users SET [Status] = 'INACTIVE' WHERE UserId = @id`);
      const res = await login(app, users.sales.username);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('ACCOUNT_INACTIVE');
    });
  });

  it('/auth/me และ logout: หลัง logout token ใช้ไม่ได้ทันที', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const token = await tokenOf(app, users.reviewer.username);
      const me = await request(app).get('/api/auth/me').set(bearer(token));
      expect(me.status).toBe(200);
      expect(me.body.data).toMatchObject({ username: users.reviewer.username, role: 'REVIEWER' });
      expect((await request(app).post('/api/auth/logout').set(bearer(token))).status).toBe(200);
      const after = await request(app).get('/api/auth/me').set(bearer(token));
      expect(after.status).toBe(401);
      expect(after.body.code).toBe('SESSION_EXPIRED');
      expect(await auditCount(db, users.reviewer.username, 'LOGOUT', 'SUCCESS')).toBe(1);
    });
  });

  it('session หมดอายุ: 401', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const token = await tokenOf(app, users.sales.username);
      await db.tx.request().input('id', sql.BigInt, users.sales.userId).query(`
UPDATE dbo.UserSessions SET CreatedAt = DATEADD(HOUR, -2, SYSUTCDATETIME()), LastSeenAt = DATEADD(MINUTE, -61, SYSUTCDATETIME()),
       ExpiresAt = DATEADD(MINUTE, -1, SYSUTCDATETIME()) WHERE UserId = @id`);
      const res = await request(app).get('/api/settings').set(bearer(token));
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('SESSION_EXPIRED');
    });
  });

  it('idle timeout ต่ออายุเมื่อใช้งาน ส่วน Remember Me อยู่ได้ 12 ชั่วโมงไม่ต่อ', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const idleToken = await tokenOf(app, users.sales.username);
      const remember = await login(app, users.reviewer.username, PW, true);
      const rememberToken = remember.body.data.token as string;
      // ย้อนเวลาไป 5 นาที
      await db.tx.request().query(`
UPDATE dbo.UserSessions SET CreatedAt = DATEADD(MINUTE, -5, CreatedAt), LastSeenAt = DATEADD(MINUTE, -5, LastSeenAt), ExpiresAt = DATEADD(MINUTE, -5, ExpiresAt)
WHERE UserId IN (SELECT UserId FROM dbo.Users WHERE Username LIKE 'zz[_]test[_]%')`);
      await request(app).get('/api/auth/me').set(bearer(idleToken)).expect(200);
      await request(app).get('/api/auth/me').set(bearer(rememberToken)).expect(200);
      const r = await db.tx.request().query<{ Username: string; minutesFromCreate: number; minutesLeft: number }>(`
SELECT u.Username, DATEDIFF(MINUTE, s.CreatedAt, s.ExpiresAt) AS minutesFromCreate, DATEDIFF(MINUTE, SYSUTCDATETIME(), s.ExpiresAt) AS minutesLeft
FROM dbo.UserSessions s JOIN dbo.Users u ON u.UserId = s.UserId WHERE u.Username LIKE 'zz[_]test[_]%'`);
      const byUser = Object.fromEntries(r.recordset.map((x) => [x.Username, x]));
      expect(byUser[users.sales.username]!.minutesLeft).toBeGreaterThanOrEqual(59);
      expect(byUser[users.reviewer.username]!.minutesFromCreate).toBe(12 * 60);
    });
  });

  it('สิทธิ์: เฉพาะ Admin จัดการผู้ใช้ได้ ทุก role เปิด settings/dashboard/notifications ได้', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      for (const u of [users.sales, users.reviewer, users.approver]) {
        const t = await tokenOf(app, u.username);
        expect((await request(app).get('/api/users').set(bearer(t))).status, u.username).toBe(403);
        expect((await request(app).post(`/api/users/${users.admin.userNo}/reset-password`).set(bearer(t))).status).toBe(403);
        expect((await request(app).get('/api/settings').set(bearer(t))).status).toBe(200);
        expect((await request(app).get('/api/dashboard').query({ from: '2026-12-01', to: '2026-12-07', role: 'ADMIN' }).set(bearer(t))).status).toBe(200);
        expect((await request(app).get('/api/notifications').set(bearer(t))).body.data).toEqual([]);
      }
      const admin = await tokenOf(app, users.admin.username);
      const list = await request(app).get('/api/users').set(bearer(admin));
      expect(list.status).toBe(200);
      expect(list.body.data.map((u: { username: string }) => u.username)).toEqual(expect.arrayContaining(Object.values(users).map((u) => u.username)));
      expect(JSON.stringify(list.body)).not.toMatch(/PasswordHash|argon2/i);
    });
  });

  it('settings: approvalEnabled จาก DB, approverRoles = [APPROVER], ไม่มีค่า SAP', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const res = await request(app).get('/api/settings').set(bearer(await tokenOf(app, users.sales.username)));
      expect(res.body.data.approval).toMatchObject({ approvalEnabled: true, approverRoles: ['APPROVER'] });
      expect(res.body.data.sap).toEqual({ serviceLayerUrl: '', companyDatabase: '', username: '', passwordMasked: '' });
      expect(res.body.data.ai.provider).toBe('');
    });
  });

  it('ผู้ใช้ใหม่: ยังไม่มีรหัสผ่าน → Reset Password → ต้องเปลี่ยนรหัสก่อนใช้งาน', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const admin = await tokenOf(app, users.admin.username);
      const body = { username: `${PREFIX}NewUser`, fullName: 'ผู้ใช้ใหม่', email: 'new@test.local', department: 'Sales', role: 'SALES' };
      expect((await request(app).post('/api/users').set(bearer(admin)).send(body)).status).toBe(201);
      const dup = await request(app).post('/api/users').set(bearer(admin)).send(body);
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('USERNAME_TAKEN');

      const created = (await request(app).get('/api/users').set(bearer(admin))).body.data.find((u: { username: string }) => u.username === `${PREFIX}newuser`);
      expect(created).toMatchObject({ role: 'SALES', status: 'ACTIVE' });
      expect((await login(app, `${PREFIX}newuser`, 'anything-123')).status).toBe(401);

      const reset = await request(app).post(`/api/users/${created.id}/reset-password`).set(bearer(admin));
      expect(reset.status).toBe(200);
      expect(reset.headers['cache-control']).toBe('no-store');
      const temp = reset.body.data.temporaryPassword as string;
      expect(temp).toHaveLength(16);

      const first = await login(app, `${PREFIX}newuser`, temp);
      expect(first.body.data.user.mustChangePassword).toBe(true);
      const t = first.body.data.token as string;
      const blocked = await request(app).get('/api/settings').set(bearer(t));
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

      const weak = await request(app).post('/api/auth/change-password').set(bearer(t)).send({ currentPassword: temp, newPassword: 'short' });
      expect(weak.status).toBe(400);
      expect(weak.body.code).toBe('WEAK_PASSWORD');
      const badCurrent = await request(app).post('/api/auth/change-password').set(bearer(t)).send({ currentPassword: 'nope', newPassword: 'Brand-new-2026' });
      expect(badCurrent.body.code).toBe('INVALID_CURRENT_PASSWORD');
      const changed = await request(app).post('/api/auth/change-password').set(bearer(t)).send({ currentPassword: temp, newPassword: 'Brand-new-2026' });
      expect(changed.status).toBe(200);

      expect((await request(app).get('/api/settings').set(bearer(t))).status).toBe(200);
      expect((await request(app).get('/api/auth/me').set(bearer(t))).body.data.mustChangePassword).toBe(false);
      expect((await login(app, `${PREFIX}newuser`, temp)).status).toBe(401);
      expect((await login(app, `${PREFIX}newuser`, 'Brand-new-2026')).status).toBe(200);
    });
  });

  it('เปลี่ยน role หรือปิดบัญชี: session เดิมของผู้ใช้นั้นใช้ไม่ได้ทันที และบันทึก Audit', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const admin = await tokenOf(app, users.admin.username);
      const salesToken = await tokenOf(app, users.sales.username);
      const reviewerToken = await tokenOf(app, users.reviewer.username);

      const upd = await request(app)
        .put(`/api/users/${users.sales.userNo}`)
        .set(bearer(admin))
        .send({ username: users.sales.username, fullName: 'ชื่อใหม่', email: 'sales@test.local', department: 'Test', role: 'REVIEWER' });
      expect(upd.status).toBe(200);
      expect((await request(app).get('/api/auth/me').set(bearer(salesToken))).status).toBe(401);
      expect((await login(app, users.sales.username)).body.data.user.role).toBe('REVIEWER');

      const off = await request(app).put(`/api/users/${users.reviewer.userNo}/status`).set(bearer(admin)).send({ active: false });
      expect(off.status).toBe(200);
      expect((await request(app).get('/api/auth/me').set(bearer(reviewerToken))).status).toBe(401);

      const audits = await db.tx.request().input('u', sql.VarChar(50), users.admin.username).query<{ FieldName: string; OldValue: string; NewValue: string }>(
        `SELECT FieldName, OldValue, NewValue FROM dbo.AuditLogs WHERE Username = @u AND [Action] = 'USER' ORDER BY AuditLogId`,
      );
      expect(audits.recordset).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ FieldName: `${users.sales.username} fullName`, NewValue: 'ชื่อใหม่' }),
          expect.objectContaining({ FieldName: `${users.sales.username} role`, OldValue: 'SALES', NewValue: 'REVIEWER' }),
          expect.objectContaining({ FieldName: `${users.reviewer.username} status`, OldValue: 'ACTIVE', NewValue: 'INACTIVE' }),
        ]),
      );
    });
  });

  it('Admin เปลี่ยน role หรือปิดบัญชีตัวเองไม่ได้ และเปลี่ยน username ไม่ได้', async () => {
    await withRollback(pool!, async (db) => {
      const { app, users } = await setupApp(db);
      const admin = await tokenOf(app, users.admin.username);
      const base = { username: users.admin.username, fullName: 'ทดสอบ admin', email: 'admin@test.local', department: 'Test' };
      expect((await request(app).put(`/api/users/${users.admin.userNo}`).set(bearer(admin)).send({ ...base, role: 'APPROVER' })).body.code).toBe('SELF_ROLE_CHANGE');
      expect((await request(app).put(`/api/users/${users.admin.userNo}/status`).set(bearer(admin)).send({ active: false })).body.code).toBe('SELF_STATUS_CHANGE');
      const rename = await request(app)
        .put(`/api/users/${users.sales.userNo}`)
        .set(bearer(admin))
        .send({ ...base, username: `${PREFIX}renamed`, role: 'SALES' });
      expect(rename.status).toBe(400);
      expect((await request(app).put('/api/users/USR-999999').set(bearer(admin)).send({ ...base, role: 'SALES' })).status).toBe(404);
    });
  });

  it('ต้องเหลือ Admin ที่ใช้งานได้อย่างน้อย 1 คน', async () => {
    await withRollback(pool!, async (db) => {
      const target = await addUser(db, 'lastadmin', 'ADMIN');
      // ใน transaction นี้ปิด Admin คนอื่นทั้งหมด (rollback ตอนจบ)
      await db.tx.request().input('id', sql.BigInt, target.userId).query(`
UPDATE u SET [Status] = 'INACTIVE' FROM dbo.Users u JOIN dbo.UserRoles ur ON ur.UserId = u.UserId WHERE ur.RoleId = 4 AND u.UserId <> @id`);
      const actor: AuthContext = { sessionId: '0', userId: '0', userNo: 'USR-0', username: 'zz_test_actor', fullName: '', email: '', role: 'ADMIN', mustChangePassword: false };
      const service = new UserService(db);
      const meta = { ip: null, userAgent: null, requestId: null };
      await expect(service.setActive(actor, target.userNo, false, meta)).rejects.toMatchObject({ code: 'LAST_ADMIN' });
      await expect(
        service.update(actor, target.userNo, { username: target.username, fullName: 'x', email: 'x@test.local', department: 'x', role: 'SALES' }, meta),
      ).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    });
  });
});
