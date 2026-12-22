import { createHash } from 'node:crypto';
import sql from 'mssql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../../src/domain/roles.js';
import { nextUserNo } from '../../src/repositories/counter.repository.js';
import { insertUser } from '../../src/repositories/user.repository.js';
import { DocumentService, uploadSteps } from '../../src/services/document.service.js';
import { SettingsService } from '../../src/services/settings.service.js';
import type { AuthContext } from '../../src/types/express.js';
import { hashPassword } from '../../src/utils/crypto.js';
import { EXE, uniquePdf } from '../fixtures/files.js';
import { buildTestApp } from '../helpers.js';
import { connectTestPool, loadDbTestConfig, withRollback, type TxDb } from './txDb.js';

/**
 * BE-4 กับ SQL Server จริงตาม backend/.env (เฉพาะ Database PASS_AI_SO*) ต้องรัน migration 0006 ก่อน
 * ทุก test อยู่ใน transaction แล้ว rollback ผู้ใช้ทดสอบขึ้นต้นด้วย zz_test_doc_
 */
const config = loadDbTestConfig();
let pool: sql.ConnectionPool | undefined;
let skipReason = config ? '' : 'ไม่มี backend/.env';
if (config) {
  try {
    pool = await connectTestPool(config, { table: 'ProcessingQueue', migration: '0006' });
  } catch (err) {
    skipReason = (err as Error).message;
  }
}
if (!pool) console.warn(`ข้าม DB test ของเอกสาร: ${skipReason}`);

const PW = 'Test-pass-2026';
const PREFIX = 'zz_test_doc_';
let pwHash = '';
let before = { docs: 0, audits: 0 };

async function snapshot(p: sql.ConnectionPool) {
  const r = await p.request().query<{ docs: number; audits: number }>(`
SELECT (SELECT COUNT(*) FROM dbo.Documents d JOIN dbo.Users u ON u.UserId = d.UploadedByUserId WHERE u.Username LIKE 'zz[_]test[_]doc[_]%') AS docs,
       (SELECT COUNT(*) FROM dbo.AuditLogs WHERE Username LIKE 'zz[_]test[_]doc[_]%') AS audits`);
  return r.recordset[0]!;
}

type Who = 'sales' | 'sales2' | 'reviewer' | 'approver' | 'admin';
const ROLE_OF: Record<Who, Role> = { sales: 'SALES', sales2: 'SALES', reviewer: 'REVIEWER', approver: 'APPROVER', admin: 'ADMIN' };

async function setup(db: TxDb) {
  const app = buildTestApp(async () => true, {}, db);
  const users = {} as Record<Who, { userId: string; userNo: string; username: string; token: string }>;
  for (const who of Object.keys(ROLE_OF) as Who[]) {
    const userNo = await nextUserNo(db.tx);
    const username = `${PREFIX}${who}`;
    const userId = await insertUser(db.tx, {
      userNo, username, fullName: `ทดสอบ ${who}`, email: `${who}@test.local`, department: 'Test',
      role: ROLE_OF[who], passwordHash: pwHash, mustChangePassword: false, actor: 'test',
    });
    const res = await request(app).post('/api/auth/login').send({ username, password: PW, remember: false });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    users[who] = { userId, userNo, username, token: res.body.data.token as string };
  }
  type App = typeof app;
  const as = (who: Who) => ({ Authorization: `Bearer ${users[who].token}` });
  const upload = (who: Who, buf: Buffer, filename: string, contentType = 'application/pdf', a: App = app) =>
    request(a).post('/api/documents').set(as(who)).field('sha256', 'f'.repeat(64)).attach('file', buf, { filename, contentType });
  const actor = (who: Who): AuthContext => ({
    sessionId: '0', userId: users[who].userId, userNo: users[who].userNo, username: users[who].username,
    fullName: who, email: `${who}@test.local`, role: ROLE_OF[who], mustChangePassword: false,
  });
  return { app, users, as, upload, actor };
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest();

async function scalar(db: TxDb, query: string, inputs: Record<string, [sql.ISqlType | (() => sql.ISqlType), unknown]> = {}): Promise<number> {
  const req = db.tx.request();
  for (const [k, [t, v]] of Object.entries(inputs)) req.input(k, t, v);
  const r = await req.query<{ n: number }>(query);
  return r.recordset[0]!.n;
}
const docsWithSha = (db: TxDb, b: Buffer) => scalar(db, 'SELECT COUNT(*) AS n FROM dbo.Documents WHERE Sha256 = @s', { s: [sql.VarBinary(32), sha(b)] });
const auditCount = (db: TxDb, username: string, action: string, result: string) =>
  scalar(db, 'SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE Username = @u AND [Action] = @a AND Result = @r', {
    u: [sql.VarChar(50), username], a: [sql.VarChar(20), action], r: [sql.VarChar(7), result],
  });

/** ตั้งสถานะตรง ๆ เพื่อจำลองผลของ worker (ใช้ใน test เท่านั้น โค้ดจริงต้องผ่าน state machine) */
async function force(db: TxDb, documentNo: string, docStatus: string, job?: { status: string; attempts?: number; nextRunMinutes?: number }) {
  await db.tx.request().input('no', sql.VarChar(20), documentNo).input('s', sql.VarChar(20), docStatus)
    .query('UPDATE dbo.Documents SET [Status] = @s WHERE DocumentNo = @no');
  if (job) {
    await db.tx.request().input('no', sql.VarChar(20), documentNo).input('s', sql.VarChar(15), job.status)
      .input('a', sql.Int, job.attempts ?? 0).input('m', sql.Int, job.nextRunMinutes ?? 0)
      .query(`UPDATE q SET [Status] = @s, Attempts = @a, NextRunAt = DATEADD(MINUTE, @m, SYSUTCDATETIME())
FROM dbo.ProcessingQueue q JOIN dbo.Documents d ON d.DocumentId = q.DocumentId WHERE d.DocumentNo = @no`);
  }
}

/** อ่าน body เป็น Buffer สำหรับ response ที่เป็นไฟล์ */
const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe.skipIf(!pool)('DB: อัปโหลดและเอกสาร (rollback ทุก test)', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    pwHash = await hashPassword(PW);
    before = await snapshot(pool!);
  });

  afterAll(async () => {
    if (!pool) return;
    const after = await snapshot(pool);
    await pool.close();
    expect(after).toEqual(before);
  });

  it('อัปโหลดสำเร็จ: QUEUED, ไฟล์อยู่ใน DocumentFiles ครบทุก byte, มีงานในคิว, SHA256 คำนวณเอง, Audit UPLOAD', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, users } = await setup(db);
      const buf = uniquePdf('ok');
      const res = await upload('sales', buf, 'ใบสั่งซื้อ ลูกค้า.pdf');
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.message).toBeUndefined();
      const d = res.body.data;
      expect(d).toMatchObject({ fileName: 'ใบสั่งซื้อ ลูกค้า.pdf', fileType: 'PDF', fileSize: buf.length, status: 'QUEUED', uploadedBy: users.sales.username });
      expect(d.id).toMatch(/^DOC-\d{4}-\d{4,}$/);
      expect(d.sha256).toBe(sha(buf).toString('hex'));

      const row = await db.tx.request().input('no', sql.VarChar(20), d.id).query<{ Content: Buffer; MimeType: string; JobType: string; JobStatus: string; Attempts: number }>(`
SELECT f.Content, doc.MimeType, q.JobType, q.[Status] AS JobStatus, q.Attempts
FROM dbo.Documents doc JOIN dbo.DocumentFiles f ON f.DocumentId = doc.DocumentId JOIN dbo.ProcessingQueue q ON q.DocumentId = doc.DocumentId
WHERE doc.DocumentNo = @no`);
      expect(row.recordset).toHaveLength(1);
      expect(row.recordset[0]!.Content.equals(buf)).toBe(true);
      expect(row.recordset[0]).toMatchObject({ MimeType: 'application/pdf', JobType: 'DOCUMENT_QUEUE', JobStatus: 'QUEUED', Attempts: 0 });
      expect(await auditCount(db, users.sales.username, 'UPLOAD', 'SUCCESS')).toBe(1);
    });
  });

  it('ไฟล์ซ้ำ (แม้ผู้อัปโหลดต่างคน): 409 พร้อมเลขเอกสารเดิม ไม่สร้างแถวใหม่ บันทึก Audit FAILED', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, users } = await setup(db);
      const buf = uniquePdf('dup');
      const first = await upload('sales', buf, 'a.pdf');
      const res = await upload('sales2', buf, 'b.pdf');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DUPLICATE_FILE');
      expect(res.body.message).toContain(first.body.data.id);
      expect(await docsWithSha(db, buf)).toBe(1);
      expect(await auditCount(db, users.sales2.username, 'UPLOAD', 'FAILED')).toBe(1);
    });
  });

  it('ไฟล์ซ้ำกับเอกสารที่ถูก Reject: อัปโหลดได้ พร้อมคำเตือนใน message และ Audit WARNING', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, users, as, app } = await setup(db);
      const buf = uniquePdf('rejected');
      const old = (await upload('sales', buf, 'a.pdf')).body.data.id as string;
      await force(db, old, 'REJECTED');
      const res = await upload('sales', buf, 'a.pdf');
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.message).toContain(old);
      expect(res.body.data.id).not.toBe(old);
      expect(await auditCount(db, users.sales.username, 'UPLOAD', 'WARNING')).toBe(1);
      // by-hash คืนเอกสารที่ยังมีผลก่อน REJECTED
      const hit = await request(app).get('/api/documents/by-hash').set(as('sales')).query({ sha256: sha(buf).toString('hex') });
      expect(hit.body.data.id).toBe(res.body.data.id);
      // ซ้ำอีกครั้งตอนนี้มีเอกสารที่ยังมีผลแล้ว = 409
      expect((await upload('sales', buf, 'a.pdf')).status).toBe(409);
    });
  });

  it('by-hash: Sales เห็นเฉพาะ id/status ของเอกสารคนอื่น, Reviewer เห็นทั้งหมด, ไม่พบ = null, Approver = 403', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app } = await setup(db);
      const buf = uniquePdf('hash');
      const id = (await upload('sales', buf, 'mine.pdf')).body.data.id as string;
      const hex = sha(buf).toString('hex');
      const other = await request(app).get('/api/documents/by-hash').set(as('sales2')).query({ sha256: hex });
      expect(other.body.data).toEqual({ id, status: 'QUEUED' });
      const own = await request(app).get('/api/documents/by-hash').set(as('sales')).query({ sha256: hex });
      expect(own.body.data).toMatchObject({ id, fileName: 'mine.pdf' });
      const rev = await request(app).get('/api/documents/by-hash').set(as('reviewer')).query({ sha256: hex });
      expect(rev.body.data).toMatchObject({ id, fileName: 'mine.pdf' });
      const none = await request(app).get('/api/documents/by-hash').set(as('sales')).query({ sha256: '0'.repeat(64) });
      expect(none.status).toBe(200);
      expect(none.body.data).toBeNull();
      expect((await request(app).get('/api/documents/by-hash').set(as('approver')).query({ sha256: hex })).status).toBe(403);
    });
  });

  it('เอกสารของคนอื่น: by-hash และ 409 ให้ Sales เห็นแค่เลขเอกสารและสถานะ ไม่มีชื่อไฟล์ ชื่อผู้อัปโหลด หรือชื่อลูกค้า', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app, users } = await setup(db);
      const buf = uniquePdf('private');
      const fileName = 'ลับเฉพาะ-บริษัทตัวอย่าง.pdf';
      const id = (await upload('sales', buf, fileName)).body.data.id as string;
      const customerName = 'บริษัท ลูกค้าลับ จำกัด';
      await db.tx.request().input('no', sql.VarChar(20), id).input('c', sql.NVarChar(200), customerName)
        .query(`UPDATE dbo.Documents SET CustomerNameFromDocument = @c, CardCode = N'C-SECRET', CustomerPo = N'PO-SECRET-1' WHERE DocumentNo = @no`);
      const secrets = [fileName, users.sales.username, 'ทดสอบ sales', customerName, 'C-SECRET', 'PO-SECRET-1'];
      const leaks = (body: unknown) => secrets.filter((s) => JSON.stringify(body).includes(s));

      const hit = await request(app).get('/api/documents/by-hash').set(as('sales2')).query({ sha256: sha(buf).toString('hex') });
      expect(hit.status).toBe(200);
      expect(Object.keys(hit.body.data).sort()).toEqual(['id', 'status']);
      expect(leaks(hit.body)).toEqual([]);

      const dup = await upload('sales2', buf, 'ของฉัน.pdf');
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('DUPLICATE_FILE');
      expect(dup.body.message).toContain(id);
      expect(dup.body.message).toContain('QUEUED');
      expect(leaks(dup.body)).toEqual([]);

      // Reviewer มีสิทธิ์ดูทุกเอกสาร จึงเห็นข้อมูลครบ
      const rev = await request(app).get('/api/documents/by-hash').set(as('reviewer')).query({ sha256: sha(buf).toString('hex') });
      expect(rev.body.data).toMatchObject({ id, fileName, uploadedBy: users.sales.username, customerName });
    });
  });

  it('Sales เห็นและเปิดได้เฉพาะเอกสารที่ตัวเองอัปโหลด ทุก endpoint (รายการ, รายละเอียด, ไฟล์, retry)', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app, users } = await setup(db);
      const tag = `scope${Date.now()}`;
      const a = (await upload('sales', uniquePdf('a'), `${tag}-a.pdf`)).body.data.id as string;
      const b = (await upload('sales2', uniquePdf('b'), `${tag}-b.pdf`)).body.data.id as string;

      const listOf = async (who: Who) =>
        ((await request(app).get('/api/documents').set(as(who)).query({ search: tag })).body.data.items as { id: string }[]).map((d) => d.id).sort();
      expect(await listOf('sales2')).toEqual([b]);
      expect(await listOf('sales')).toEqual([a]);
      for (const who of ['reviewer', 'approver', 'admin'] as const) expect(await listOf(who)).toEqual([a, b].sort());

      await force(db, a, 'ERROR', { status: 'FAILED', attempts: 0 });
      for (const [method, path] of [['get', `/api/documents/${a}`], ['get', `/api/documents/${a}/file`], ['get', `/api/documents/${a}/file?download=1`], ['post', `/api/documents/${a}/retry`]] as const) {
        const res = await request(app)[method](path).set(as('sales2'));
        expect(res.status, `${method} ${path}`).toBe(404);
        expect(res.body.code).toBe('DOCUMENT_NOT_FOUND');
      }
      // ถูกปฏิเสธแล้วต้องไม่มี Audit DOWNLOAD และสถานะไม่เปลี่ยน
      expect(await auditCount(db, users.sales2.username, 'DOWNLOAD', 'SUCCESS')).toBe(0);
      expect((await request(app).get(`/api/documents/${a}`).set(as('sales'))).body.data.status).toBe('ERROR');
      // role อื่นเปิดได้
      for (const who of ['reviewer', 'approver', 'admin'] as const) {
        expect((await request(app).get(`/api/documents/${a}/file`).set(as(who))).status, who).toBe(200);
      }
    });
  });

  it('ไฟล์ต้นฉบับ: ส่งทีละช่วงครบทุก byte, header ถูกต้อง, inline/attachment, Audit DOWNLOAD', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app, users } = await setup(db);
      const buf = uniquePdf('big', 2_500_000); // มากกว่า 2 ช่วง (ช่วงละ 1 MB)
      const id = (await upload('sales', buf, 'ใบสั่งซื้อ (1).pdf')).body.data.id as string;

      const res = await request(app).get(`/api/documents/${id}/file`).set(as('sales')).buffer(true).parse(binary);
      expect(res.status).toBe(200);
      expect((res.body as Buffer).equals(buf)).toBe(true);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-length']).toBe(String(buf.length));
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-disposition']).toMatch(/^inline; filename="[^"]+"; filename\*=UTF-8''/);
      expect(decodeURIComponent(res.headers['content-disposition']!.split("UTF-8''")[1]!)).toBe('ใบสั่งซื้อ (1).pdf');

      const dl = await request(app).get(`/api/documents/${id}/file?download=1`).set(as('sales')).buffer(true).parse(binary);
      expect(dl.headers['content-disposition']).toMatch(/^attachment;/);
      expect(await auditCount(db, users.sales.username, 'DOWNLOAD', 'SUCCESS')).toBe(2);
    });
  });

  it('ผ่าน API จริง: ไฟล์ปลอม 415, เกิน 20 MB 413, Approver อัปโหลด 403 และไม่มีอะไรถูกบันทึก', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, users } = await setup(db);
      const countMine = () => scalar(db, 'SELECT COUNT(*) AS n FROM dbo.Documents WHERE UploadedByUserId IN (@a, @b)', {
        a: [sql.BigInt, users.sales.userId], b: [sql.BigInt, users.approver.userId],
      });
      expect((await upload('sales', EXE, 'invoice.pdf')).status).toBe(415);
      expect((await upload('sales', uniquePdf('png'), 'po.png', 'image/png')).status).toBe(415);
      const big = uniquePdf('huge', 20 * 1024 * 1024);
      const tooBig = await upload('sales', big, 'huge.pdf');
      expect(tooBig.status).toBe(413);
      expect(tooBig.body.code).toBe('FILE_TOO_LARGE');
      expect((await upload('approver', uniquePdf('p'), 'p.pdf')).status).toBe(403);
      expect(await countMine()).toBe(0);
    });
  });

  it('transaction rollback: ล้มตอนสร้างงานในคิวหรือตอนบันทึกไฟล์ ไม่มีเอกสาร ไฟล์ หรือ Audit ค้าง', async () => {
    await withRollback(pool!, async (db) => {
      const { actor, users } = await setup(db);
      const settings = new SettingsService(db);
      const fail = () => Promise.reject(new Error('จำลองให้ล้มกลาง transaction'));
      for (const broken of [{ insertProcessingJob: fail }, { insertDocumentFile: fail }, { insertAudit: fail }]) {
        const svc = new DocumentService(db, settings, { ...uploadSteps, ...broken });
        const buf = uniquePdf('rollback');
        await expect(
          svc.upload(actor('sales'), { originalname: 'r.pdf', mimetype: 'application/pdf', size: buf.length, buffer: buf }, { ip: null, userAgent: null, requestId: null }),
        ).rejects.toThrow('จำลองให้ล้ม');
        expect(await docsWithSha(db, buf), Object.keys(broken)[0]).toBe(0);
      }
      expect(await scalar(db, 'SELECT COUNT(*) AS n FROM dbo.DocumentFiles f WHERE NOT EXISTS (SELECT 1 FROM dbo.Documents d WHERE d.DocumentId = f.DocumentId)')).toBe(0);
      expect(await auditCount(db, users.sales.username, 'UPLOAD', 'SUCCESS')).toBe(0);
    });
  });

  it('รายการ: กรองสถานะ (status[]), ค้นหา, แบ่งหน้า, เรียงตามชื่อไฟล์', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app } = await setup(db);
      const tag = `list${Date.now()}`;
      const ids: string[] = [];
      for (const n of ['c', 'a', 'b']) ids.push((await upload('reviewer', uniquePdf(n), `${tag}-${n}.pdf`)).body.data.id as string);
      await force(db, ids[0]!, 'ERROR');

      const get = (query: Record<string, string>) => request(app).get('/api/documents').set(as('reviewer')).query({ search: tag, ...query });
      const all = await get({});
      expect(all.body.data).toMatchObject({ total: 3, page: 1, pageSize: 1000 });
      expect((await get({ 'status[]': 'ERROR' })).body.data.items.map((d: { id: string }) => d.id)).toEqual([ids[0]]);
      const p2 = await get({ pageSize: '2', page: '2', sortField: 'fileName', sortOrder: 'asc' });
      expect(p2.body.data).toMatchObject({ total: 3, page: 2, pageSize: 2 });
      expect(p2.body.data.items.map((d: { fileName: string }) => d.fileName)).toEqual([`${tag}-c.pdf`]);
      expect((await get({ 'status[]': 'NOPE' })).status).toBe(400);
      // ค้นหาด้วยอักขระ wildcard ไม่ทำให้เจอทุกแถว
      expect((await request(app).get('/api/documents').set(as('reviewer')).query({ search: `${tag}%` })).body.data.total).toBe(0);
    });
  });

  it('Retry: ERROR → QUEUED (ใช้งานเดิม), ครบจำนวน 409, POSTING_UNKNOWN 409, NEED_MAPPING → งาน mapping ใหม่, RETRY_WAIT ทำทันที', async () => {
    await withRollback(pool!, async (db) => {
      const { upload, as, app, users } = await setup(db);
      const retry = (id: string, who: Who = 'sales') => request(app).post(`/api/documents/${id}/retry`).set(as(who));
      const newDoc = async (n: string) => (await upload('sales', uniquePdf(n), `${n}.pdf`)).body.data.id as string;
      const jobs = (id: string) => db.tx.request().input('no', sql.VarChar(20), id).query<{ JobType: string; Status: string; Due: number }>(`
SELECT q.JobType, q.[Status], CASE WHEN q.NextRunAt <= SYSUTCDATETIME() THEN 1 ELSE 0 END AS Due
FROM dbo.ProcessingQueue q JOIN dbo.Documents d ON d.DocumentId = q.DocumentId WHERE d.DocumentNo = @no ORDER BY q.JobId`);

      const queued = await newDoc('queued');
      expect((await retry(queued)).body.code).toBe('RETRY_NOT_ALLOWED');

      const err = await newDoc('error');
      await force(db, err, 'ERROR', { status: 'FAILED', attempts: 1 });
      const ok = await retry(err);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.data.status).toBe('QUEUED');
      expect((await jobs(err)).recordset).toEqual([{ JobType: 'DOCUMENT_QUEUE', Status: 'QUEUED', Due: 1 }]);
      expect(await auditCount(db, users.sales.username, 'RETRY', 'SUCCESS')).toBe(1);

      const maxed = await newDoc('maxed');
      await force(db, maxed, 'ERROR', { status: 'FAILED', attempts: 999 });
      expect((await retry(maxed)).body.code).toBe('RETRY_LIMIT_REACHED');

      const unknown = await newDoc('unknown');
      await force(db, unknown, 'POSTING_UNKNOWN', { status: 'COMPLETED' });
      const u = await retry(unknown);
      expect(u.status).toBe(409);
      expect(u.body.code).toBe('POSTING_UNKNOWN');

      const mapping = await newDoc('mapping');
      await force(db, mapping, 'NEED_MAPPING', { status: 'COMPLETED' });
      expect((await retry(mapping)).body.data.status).toBe('QUEUED');
      expect((await jobs(mapping)).recordset.map((j) => `${j.JobType}:${j.Status}`)).toEqual(['DOCUMENT_QUEUE:COMPLETED', 'MASTER_DATA_MAPPING:QUEUED']);

      const waiting = await newDoc('waiting');
      await force(db, waiting, 'RETRY_WAIT', { status: 'RETRY_WAIT', attempts: 1, nextRunMinutes: 30 });
      expect((await jobs(waiting)).recordset[0]!.Due).toBe(0);
      expect((await retry(waiting)).body.data.status).toBe('RETRY_WAIT');
      expect((await jobs(waiting)).recordset[0]!.Due).toBe(1);

      expect((await retry(err, 'approver')).status).toBe(403);
    });
  });

  it('GET /customers คืน [] (รอ BE-7)', async () => {
    await withRollback(pool!, async (db) => {
      const { as, app } = await setup(db);
      const res = await request(app).get('/api/customers').set(as('sales'));
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });
  });
});
