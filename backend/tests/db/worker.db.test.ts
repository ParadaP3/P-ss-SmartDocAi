import { createHash, randomInt } from 'node:crypto';
import sql from 'mssql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database, PoolDb, type Db, type Queryable } from '../../src/config/db.js';
import type { Role } from '../../src/domain/roles.js';
import { PermanentAiError, TransientAiError, type AiExtractionInput, type AiExtractionProvider } from '../../src/integrations/ai/aiProvider.js';
import { MockAiProvider } from '../../src/integrations/ai/mockAiProvider.js';
import { nextUserNo } from '../../src/repositories/counter.repository.js';
import {
  insertDocument,
  insertDocumentFile,
  insertProcessingJob,
  listPickableJobs,
  transitionDocumentStatus,
} from '../../src/repositories/document.repository.js';
import { claimNextJob } from '../../src/repositories/processing.repository.js';
import { insertUser } from '../../src/repositories/user.repository.js';
import { DocumentService } from '../../src/services/document.service.js';
import { SettingsService } from '../../src/services/settings.service.js';
import type { AuthContext } from '../../src/types/express.js';
import { hashPassword } from '../../src/utils/crypto.js';
import { ProcessingWorker, type WorkerOptions } from '../../src/workers/processingWorker.js';
import { PNG } from '../fixtures/files.js';
import { textPdf } from '../fixtures/pdf.js';
import { buildTestApp, silentLogger } from '../helpers.js';
import { connectTestPool, loadDbTestConfig, withRollback, type TxDb } from './txDb.js';

/**
 * BE-5 Processing Worker กับ SQL Server จริงตาม backend/.env (เฉพาะ Database PASS_AI_SO*) ต้องรัน migration 0008 ก่อน
 *
 * กันไม่ให้แตะข้อมูลอื่น:
 * - worker ใน test ทุกตัวตั้ง scope = เอกสารที่ test สร้างเองเท่านั้น
 * - นาฬิกาของ worker ใน test อยู่ปี 9000 และงานของ test มี NextRunAt ปี 9000
 *   worker จริงที่เปิดค้างอยู่ (นาฬิกาปัจจุบัน) จึงไม่หยิบ ไม่กู้ และไม่เห็นงานของ test
 * - กลุ่มแรกอยู่ใน transaction แล้ว rollback, กลุ่ม "สอง worker พร้อมกัน" ต้อง commit จริง
 *   (ผู้ใช้ zz_test_wk_*) และลบทิ้งใน afterAll เสมอแม้ test ไม่ผ่าน (beforeAll ลบของค้างจากรอบก่อนด้วย)
 * - worker ไม่เขียน AuditLogs จึงลบข้อมูลทดสอบได้ครบ
 */
const config = loadDbTestConfig();
let pool: sql.ConnectionPool | undefined;
let skipReason = config ? '' : 'ไม่มี backend/.env';
if (config) {
  try {
    pool = await connectTestPool(config, { table: 'DocumentExtractions', migration: '0008' });
  } catch (err) {
    skipReason = (err as Error).message;
  }
}
if (!pool) console.warn(`ข้าม DB test ของ worker: ${skipReason}`);

const BASE_TIME = Date.UTC(9000, 0, 1);
const POLICY = { maxRetryCount: 3, retryIntervalSec: 60 };
const META = { ip: '127.0.0.1', userAgent: 'vitest', requestId: 'test-worker' };
const PREFIX = 'zz_test_wk_';

class TestClock {
  t = BASE_TIME;
  now = () => new Date(this.t);
  advance(seconds: number) {
    this.t += seconds * 1000;
  }
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest();
const rnd = () => String(randomInt(10_000_000, 99_999_999));
const samplePdf = () => textPdf(['TEST BUYER CO., LTD.', 'Tax ID 0105500000011', 'PO Number PO-ZZ-0001', 'Currency THB', 'Grand Total 1,070.00']);

/** เอกสารทดสอบสถานะ QUEUED พร้อมงานในคิวที่ NextRunAt = ปี 9000 (ไม่ใช้ตัวนับเลขเอกสารจริง) */
async function addDoc(q: Queryable, userId: string, fileName: string, content: Buffer = samplePdf()) {
  const documentNo = `DOC-9000-${rnd()}`;
  const jobNo = `JOB-9${rnd()}`;
  const png = fileName.endsWith('.png');
  const id = await insertDocument(q, {
    documentNo, fileName, fileType: png ? 'PNG' : 'PDF', mimeType: png ? 'image/png' : 'application/pdf',
    fileSize: content.length, sha256: sha(content), uploadedByUserId: userId,
  });
  await insertDocumentFile(q, id, content);
  await transitionDocumentStatus(q, id, 'NEW', 'QUEUED');
  await insertProcessingJob(q, { jobNo, documentId: id, jobType: 'DOCUMENT_QUEUE' });
  await q.request().input('id', sql.BigInt, id).input('t', sql.DateTime2(3), new Date(BASE_TIME))
    .query('UPDATE dbo.ProcessingQueue SET NextRunAt = @t WHERE DocumentId = @id');
  return { id, documentNo, jobNo };
}

interface State {
  doc: string; job: string; attempts: number; jobType: string; nextRunAt: Date; lockedBy: string | null;
  errorMessage: string | null; jobError: string | null; customerPo: string | null; customerName: string | null; taxId: string | null;
  total: number | null; confidence: number | null; seconds: number | null; cancelReason: string | null; extractions: number; logs: string;
}

async function state(q: Queryable, documentId: string): Promise<State> {
  const r = await q.request().input('id', sql.BigInt, documentId).query<State>(`
SELECT d.[Status] AS doc, j.[Status] AS job, j.Attempts AS attempts, j.JobType AS jobType, j.NextRunAt AS nextRunAt, j.LockedBy AS lockedBy,
       d.ErrorMessage AS errorMessage, j.ErrorMessage AS jobError, d.CustomerPo AS customerPo, d.CustomerNameFromDocument AS customerName,
       d.CustomerTaxIdFromDocument AS taxId, CAST(d.DocumentTotal AS float) AS total, CAST(d.AiConfidence AS float) AS confidence,
       d.ProcessingTimeSec AS seconds, d.CancelReason AS cancelReason,
       (SELECT COUNT(*) FROM dbo.DocumentExtractions e WHERE e.DocumentId = d.DocumentId) AS extractions,
       ISNULL((SELECT STRING_AGG(l.[Message], N' | ') WITHIN GROUP (ORDER BY l.JobLogId) FROM dbo.JobLogs l WHERE l.QueueType = 'PROCESSING' AND l.JobId = j.JobId), N'') AS logs
FROM dbo.Documents d
CROSS APPLY (SELECT TOP (1) * FROM dbo.ProcessingQueue x WHERE x.DocumentId = d.DocumentId ORDER BY x.JobId DESC) j
WHERE d.DocumentId = @id`);
  return r.recordset[0]!;
}

async function extraction(q: Queryable, documentId: string) {
  const r = await q.request().input('id', sql.BigInt, documentId).query<{
    Provider: string; Model: string; SourceKind: string; SchemaValid: boolean; ParsedJson: string | null; RawResponse: string | null;
    ExtractedText: string | null; Confidence: number | null; SchemaVersion: string; AttemptNo: number; ErrorMessage: string | null;
  }>('SELECT * FROM dbo.DocumentExtractions WHERE DocumentId = @id ORDER BY AttemptNo');
  return r.recordset;
}

function makeWorker(db: Db, clock: TestClock, scope: string[], over: Partial<WorkerOptions> & { provider?: AiExtractionProvider } = {}) {
  const { provider = new MockAiProvider(), ...opts } = over;
  return new ProcessingWorker(db, { retryPolicy: async () => POLICY }, provider, silentLogger, {
    workerId: `test-${rnd()}`, leaseSeconds: 600, jobTimeoutMs: 30_000, pollIntervalMs: 1000, pdfMinTextChars: 10,
    now: clock.now, scope, ...opts,
  });
}

/** จำลอง worker ที่หยิบงานแล้วตายทันที (ไม่ทำอะไรต่อ) */
async function claimAndDie(db: Db, clock: TestClock, scope: string[], workerId: string) {
  return db.transaction(async (q) => {
    const job = await claimNextJob(q, { workerId, now: clock.now(), leaseSeconds: 60, scope });
    if (!job) throw new Error('ไม่มีงานให้หยิบ');
    await transitionDocumentStatus(q, job.DocumentId, job.PreviousStatus === 'RETRY_WAIT' ? 'RETRY_WAIT' : 'QUEUED', 'PROCESSING');
    return job;
  });
}

/** provider ที่ทำงานพิเศษก่อนคืนผล (เช่น ยกเลิกเอกสารระหว่างประมวลผล) */
class HookProvider implements AiExtractionProvider {
  readonly name = 'MOCK' as const;
  calls = 0;
  constructor(private readonly before: (input: AiExtractionInput) => Promise<void> = async () => undefined, private readonly inner = new MockAiProvider()) {}
  async extract(input: AiExtractionInput) {
    this.calls += 1;
    await this.before(input);
    return this.inner.extract(input);
  }
}

type Who = 'sales' | 'sales2' | 'reviewer' | 'approver' | 'admin';
const ROLE_OF: Record<Who, Role> = { sales: 'SALES', sales2: 'SALES', reviewer: 'REVIEWER', approver: 'APPROVER', admin: 'ADMIN' };
const PW = 'Test-pass-2026';
let pwHash = '';

async function setupUsers(db: TxDb, login = false) {
  const users = {} as Record<Who, { userId: string; userNo: string; username: string; token: string }>;
  const app = buildTestApp(async () => true, {}, db);
  for (const who of Object.keys(ROLE_OF) as Who[]) {
    const userNo = await nextUserNo(db.tx);
    const username = `${PREFIX}${who}`;
    const userId = await insertUser(db.tx, {
      userNo, username, fullName: `ทดสอบ ${who}`, email: `${who}@test.local`, department: 'Test',
      role: ROLE_OF[who], passwordHash: pwHash, mustChangePassword: false, actor: 'test',
    });
    let token = '';
    if (login) {
      const res = await request(app).post('/api/auth/login').send({ username, password: PW, remember: false });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      token = res.body.data.token as string;
    }
    users[who] = { userId, userNo, username, token };
  }
  const actor = (who: Who): AuthContext => ({
    sessionId: '0', userId: users[who].userId, userNo: users[who].userNo, username: users[who].username,
    fullName: who, email: `${who}@test.local`, role: ROLE_OF[who], mustChangePassword: false,
  });
  const as = (who: Who) => ({ Authorization: `Bearer ${users[who].token}` });
  return { users, actor, app, as };
}

describe.skipIf(!pool)('DB: Processing Worker (rollback ทุก test)', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    pwHash = await hashPassword(PW);
  });

  it('Digital PDF: QUEUED → PROCESSING → EXTRACTED → NEED_MAPPING บันทึกผลดิบ + ผลที่ผ่าน schema + provider MOCK', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const clock = new TestClock();
      const w = makeWorker(db, clock, [d.id]);
      const r = await w.runOnce();
      expect(r).toMatchObject({ kind: 'processed', jobNo: d.jobNo, outcome: 'NEED_MAPPING' });

      const s = await state(db.tx, d.id);
      expect(s).toMatchObject({
        doc: 'NEED_MAPPING', job: 'COMPLETED', attempts: 1, jobType: 'MASTER_DATA_MAPPING', lockedBy: null, errorMessage: null,
        customerPo: 'PO-ZZ-0001', customerName: 'TEST BUYER CO., LTD.', taxId: '0105500000011', total: 1070, extractions: 1,
      });
      expect(s.confidence).toBeGreaterThan(0);
      expect(s.logs).toContain('เริ่มงานครั้งที่ 1');
      expect(s.logs).toContain('NEED_MAPPING');

      const [e] = await extraction(db.tx, d.id);
      expect(e).toMatchObject({ Provider: 'MOCK', SourceKind: 'DIGITAL', SchemaValid: true, SchemaVersion: '1', AttemptNo: 1, ErrorMessage: null });
      expect(e!.ExtractedText).toContain('PO-ZZ-0001');
      expect(JSON.parse(e!.ParsedJson!).header.customerPo).toBe('PO-ZZ-0001');
      expect(e!.RawResponse).toBeTruthy();

      expect(await w.runOnce()).toEqual({ kind: 'idle', recovered: 0 });
    });
  });

  it('Scanned PDF และรูปภาพ: ค่าที่แต่งขึ้นมีคำว่า MOCK, SourceKind SCANNED / IMAGE', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const scanned = await addDoc(db.tx, users.sales.userId, 'scan.pdf', textPdf([]));
      const image = await addDoc(db.tx, users.sales.userId, 'photo.png', Buffer.concat([PNG, Buffer.from(rnd())]));
      const w = makeWorker(db, new TestClock(), [scanned.id, image.id]);
      expect((await w.runOnce()).kind).toBe('processed');
      expect((await w.runOnce()).kind).toBe('processed');
      for (const [doc, kind] of [[scanned, 'SCANNED'], [image, 'IMAGE']] as const) {
        const s = await state(db.tx, doc.id);
        expect(s.doc).toBe('NEED_MAPPING');
        expect(s.customerName).toContain('MOCK');
        expect(s.customerPo).toContain('MOCK');
        expect(s.total).toBeNull();
        expect((await extraction(db.tx, doc.id))[0]).toMatchObject({ Provider: 'MOCK', SourceKind: kind, SchemaValid: true, Confidence: 0 });
      }
    });
  });

  it('ผลไม่ผ่าน schema → NEED_REVIEW เก็บผลดิบไว้ ParsedJson = NULL', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po-mock-invalid.pdf');
      expect(await makeWorker(db, new TestClock(), [d.id]).runOnce()).toMatchObject({ outcome: 'NEED_REVIEW' });
      const s = await state(db.tx, d.id);
      expect(s).toMatchObject({ doc: 'NEED_REVIEW', job: 'COMPLETED', extractions: 1 });
      expect(s.errorMessage).toContain('ไม่ผ่านการตรวจรูปแบบ');
      const [e] = await extraction(db.tx, d.id);
      expect(e).toMatchObject({ SchemaValid: false, ParsedJson: null });
      expect(e!.RawResponse).toContain('MOCK');
      expect(e!.ErrorMessage).toBeTruthy();
    });
  });

  it('error ชั่วคราว: RETRY_WAIT แบบ exponential backoff (60 → 120 วินาที) แล้วครบ 3 ครั้งเป็น FAILED / ERROR', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po-mock-error.pdf');
      const clock = new TestClock();
      const w = makeWorker(db, clock, [d.id]);

      expect(await w.runOnce()).toMatchObject({ outcome: 'RETRY_WAIT' });
      let s = await state(db.tx, d.id);
      expect(s).toMatchObject({ doc: 'RETRY_WAIT', job: 'RETRY_WAIT', attempts: 1, lockedBy: null, extractions: 0 });
      expect(s.nextRunAt.getTime()).toBe(clock.t + 60_000);
      expect(s.errorMessage).toContain('1/3');

      // ยังไม่ถึงเวลา = ไม่หยิบ และไม่เรียก AI
      expect((await w.runOnce()).kind).toBe('idle');
      clock.advance(60);
      expect(await w.runOnce()).toMatchObject({ outcome: 'RETRY_WAIT' });
      s = await state(db.tx, d.id);
      expect(s.attempts).toBe(2);
      expect(s.nextRunAt.getTime()).toBe(clock.t + 120_000);

      clock.advance(120);
      expect(await w.runOnce()).toMatchObject({ outcome: 'ERROR' });
      s = await state(db.tx, d.id);
      expect(s).toMatchObject({ doc: 'ERROR', job: 'FAILED', attempts: 3 });
      expect(s.errorMessage).toContain('3/3');
      clock.advance(86_400);
      expect((await w.runOnce()).kind).toBe('idle');
    });
  });

  it('error ถาวร → ERROR ทันทีครั้งแรก', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po-mock-fatal.pdf');
      expect(await makeWorker(db, new TestClock(), [d.id]).runOnce()).toMatchObject({ outcome: 'ERROR' });
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'ERROR', job: 'FAILED', attempts: 1 });
    });
  });

  it('ข้ามเอกสาร CANCELLED: ยกเลิกแล้วไม่หยิบ แม้งานในคิวยังค้างเป็น QUEUED', async () => {
    await withRollback(pool!, async (db) => {
      const { users, actor } = await setupUsers(db);
      const settings = new SettingsService(db);
      const docs = new DocumentService(db, settings);
      const a = await addDoc(db.tx, users.sales.userId, 'a.pdf');
      const b = await addDoc(db.tx, users.sales.userId, 'b.pdf');
      await docs.cancel(actor('admin'), a.documentNo, 'ทดสอบ worker', META);
      await docs.cancel(actor('admin'), b.documentNo, 'ทดสอบ worker', META);
      // จำลองงานที่ยังไม่ถูกยกเลิก (กันซ้ำอีกชั้นใน PICKABLE_JOB_WHERE)
      await db.tx.request().input('id', sql.BigInt, b.id).query(`UPDATE dbo.ProcessingQueue SET [Status] = 'QUEUED', CompletedAt = NULL WHERE DocumentId = @id`);

      const provider = new HookProvider();
      expect(await makeWorker(db, new TestClock(), [a.id, b.id], { provider }).runOnce()).toEqual({ kind: 'idle', recovered: 0 });
      expect(provider.calls).toBe(0);
      expect(await state(db.tx, a.id)).toMatchObject({ doc: 'CANCELLED', job: 'CANCELLED', attempts: 0, extractions: 0 });
      expect(await state(db.tx, b.id)).toMatchObject({ doc: 'CANCELLED', job: 'QUEUED', attempts: 0, extractions: 0 });
    });
  });

  it('ยกเลิกระหว่างประมวลผล: ทิ้งผล ไม่บันทึก DocumentExtractions ไม่เขียนทับ CANCELLED', async () => {
    await withRollback(pool!, async (db) => {
      const { users, actor } = await setupUsers(db);
      const docs = new DocumentService(db, new SettingsService(db));
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const provider = new HookProvider(async () => {
        await docs.cancel(actor('admin'), d.documentNo, 'ยกเลิกระหว่างประมวลผล', META);
      });
      expect(await makeWorker(db, new TestClock(), [d.id], { provider }).runOnce()).toMatchObject({ outcome: 'DISCARDED_CANCELLED' });
      expect(provider.calls).toBe(1);
      const s = await state(db.tx, d.id);
      expect(s).toMatchObject({
        doc: 'CANCELLED', job: 'CANCELLED', cancelReason: 'ยกเลิกระหว่างประมวลผล', extractions: 0,
        customerPo: null, customerName: null, confidence: null, seconds: null, errorMessage: null,
      });
      expect(s.logs).toContain('ทิ้งผล');
    });
  });

  it('ยกเลิกระหว่างประมวลผลแล้ว AI error: ไม่เปลี่ยนเป็น RETRY_WAIT หรือ ERROR', async () => {
    await withRollback(pool!, async (db) => {
      const { users, actor } = await setupUsers(db);
      const docs = new DocumentService(db, new SettingsService(db));
      const t = await addDoc(db.tx, users.sales.userId, 'transient.pdf');
      const p = await addDoc(db.tx, users.sales.userId, 'permanent.pdf');
      for (const [doc, err] of [[t, new TransientAiError('ช้า')], [p, new PermanentAiError('ไม่รับไฟล์')]] as const) {
        const provider = new HookProvider(async () => {
          await docs.cancel(actor('admin'), doc.documentNo, 'ยกเลิก', META);
          throw err;
        });
        expect(await makeWorker(db, new TestClock(), [doc.id], { provider }).runOnce()).toMatchObject({ outcome: 'DISCARDED_CANCELLED' });
        expect(await state(db.tx, doc.id)).toMatchObject({ doc: 'CANCELLED', job: 'CANCELLED', attempts: 1, errorMessage: null, extractions: 0 });
      }
    });
  });

  it('ยกเลิกหลังอ่านเสร็จแต่ก่อนขั้นจับคู่: ไม่เปลี่ยน CANCELLED เป็น NEED_MAPPING', async () => {
    await withRollback(pool!, async (db) => {
      const { users, actor } = await setupUsers(db);
      const docs = new DocumentService(db, new SettingsService(db));
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const w = makeWorker(db, new TestClock(), [d.id]);
      // แทรกการยกเลิกหลัง commitExtraction (EXTRACTED) ก่อน commitMapping
      const original = (w as unknown as { commitMapping: (j: unknown) => Promise<string> }).commitMapping.bind(w);
      (w as unknown as { commitMapping: (j: unknown) => Promise<string> }).commitMapping = async (j) => {
        expect((await state(db.tx, d.id)).doc).toBe('EXTRACTED');
        await docs.cancel(actor('admin'), d.documentNo, 'ยกเลิกตอน EXTRACTED', META);
        return original(j);
      };
      expect(await w.runOnce()).toMatchObject({ outcome: 'DISCARDED_CANCELLED' });
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'CANCELLED', job: 'CANCELLED', cancelReason: 'ยกเลิกตอน EXTRACTED' });
    });
  });

  it('worker ตายกลางงาน: lock หมดอายุแล้ว worker อื่นกู้กลับเข้าคิวและทำต่อจนเสร็จ (Attempts นับทุกครั้งที่หยิบ)', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const clock = new TestClock();
      await claimAndDie(db, clock, [d.id], 'dead-worker-1');
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'PROCESSING', job: 'RUNNING', attempts: 1, lockedBy: 'dead-worker-1' });

      const w = makeWorker(db, clock, [d.id]);
      // lock ยังไม่หมดอายุ: ไม่กู้ ไม่หยิบซ้ำ
      expect(await w.runOnce()).toEqual({ kind: 'idle', recovered: 0 });
      clock.advance(61);
      expect(await w.runOnce()).toMatchObject({ kind: 'processed', recovered: 1, outcome: 'NEED_MAPPING' });
      const s = await state(db.tx, d.id);
      expect(s).toMatchObject({ doc: 'NEED_MAPPING', job: 'COMPLETED', attempts: 2, extractions: 1 });
      expect(s.logs).toContain('dead-worker-1 หยุดทำงาน');
    });
  });

  it('worker ตายหลังบันทึกผล AI แล้ว (EXTRACTED): กู้แล้วใช้ผลเดิม ไม่เรียก AI ซ้ำ', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const clock = new TestClock();
      const first = new HookProvider();
      const w1 = makeWorker(db, clock, [d.id], { provider: first, workerId: 'dies-after-extract' });
      // ตายหลัง commitExtraction: ถึงขั้นจับคู่แล้วหยุดนิ่ง ไม่เขียนอะไรต่อ (transaction เดียวกันห้ามมี query ซ้อน จึงรอสัญญาณแทนการวนถาม)
      let reached!: () => void;
      const atMapping = new Promise<void>((resolve) => {
        reached = resolve;
      });
      (w1 as unknown as { commitMapping: () => Promise<never> }).commitMapping = () => {
        reached();
        return new Promise<never>(() => undefined);
      };
      void w1.runOnce();
      await atMapping;
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'EXTRACTED', job: 'RUNNING', extractions: 1 });
      expect(first.calls).toBe(1);

      clock.advance(601);
      const second = new HookProvider();
      expect(await makeWorker(db, clock, [d.id], { provider: second }).runOnce()).toMatchObject({ recovered: 1, outcome: 'NEED_MAPPING' });
      expect(second.calls).toBe(0);
      const s = await state(db.tx, d.id);
      expect(s).toMatchObject({ doc: 'NEED_MAPPING', job: 'COMPLETED', attempts: 2, extractions: 1 });
      expect(s.logs).toContain('ใช้ผลอ่านเดิม');
    });
  });

  it('worker ตายซ้ำจนครบ maxRetryCount: FAILED / ERROR ไม่วนกลับเข้าคิวอีก', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const clock = new TestClock();
      const w = makeWorker(db, clock, [d.id]);
      for (let n = 1; n <= POLICY.maxRetryCount; n += 1) {
        await claimAndDie(db, clock, [d.id], `dead-${n}`);
        clock.advance(61);
        expect(await w.recoverExpired()).toBe(1);
        const s = await state(db.tx, d.id);
        if (n < POLICY.maxRetryCount) expect(s, `รอบ ${n}`).toMatchObject({ doc: 'QUEUED', job: 'QUEUED', attempts: n });
        else expect(s).toMatchObject({ doc: 'ERROR', job: 'FAILED', attempts: n });
      }
      const s = await state(db.tx, d.id);
      expect(s.errorMessage).toContain(`${POLICY.maxRetryCount}/${POLICY.maxRetryCount}`);
      clock.advance(86_400);
      expect(await w.runOnce()).toEqual({ kind: 'idle', recovered: 0 });
    });
  });

  it('worker ช้าจน lock หมดอายุและถูกกู้ไปแล้ว: เมื่อกลับมาบันทึกผลไม่ได้ (LOST_LOCK) ไม่มีผลซ้ำ', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      const clock = new TestClock();
      const fast = makeWorker(db, clock, [d.id], { workerId: 'fast' });
      const slow = makeWorker(db, clock, [d.id], {
        workerId: 'slow',
        leaseSeconds: 60,
        provider: new HookProvider(async () => {
          clock.advance(61);
          expect(await fast.runOnce()).toMatchObject({ recovered: 1, outcome: 'NEED_MAPPING' });
        }),
      });
      expect(await slow.runOnce()).toMatchObject({ outcome: 'LOST_LOCK' });
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'NEED_MAPPING', job: 'COMPLETED', attempts: 2, extractions: 1 });
    });
  });

  it('เปลี่ยนสถานะข้ามขั้นถูกปฏิเสธ และสถานะเดิมไม่ตรงถูกปฏิเสธ (สถานะในฐานข้อมูลไม่เปลี่ยน)', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      await expect(transitionDocumentStatus(db.tx, d.id, 'QUEUED', 'NEED_MAPPING')).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
      await expect(transitionDocumentStatus(db.tx, d.id, 'QUEUED', 'EXTRACTED')).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
      await expect(transitionDocumentStatus(db.tx, d.id, 'PROCESSING', 'EXTRACTED')).rejects.toMatchObject({ code: 'STATUS_CHANGED' });
      expect((await state(db.tx, d.id)).doc).toBe('QUEUED');
    });
  });

  it('worker หยิบเฉพาะเอกสารใน scope และงานของ test (ปี 9000) ไม่อยู่ในรายการที่ worker จริงเห็น', async () => {
    await withRollback(pool!, async (db) => {
      const { users } = await setupUsers(db);
      const a = await addDoc(db.tx, users.sales.userId, 'a.pdf');
      const b = await addDoc(db.tx, users.sales.userId, 'b.pdf');
      expect(await makeWorker(db, new TestClock(), [a.id]).runOnce()).toMatchObject({ documentId: a.id });
      expect(await makeWorker(db, new TestClock(), [a.id]).runOnce()).toMatchObject({ kind: 'idle' });
      expect((await state(db.tx, b.id)).doc).toBe('QUEUED');
      const visibleNow = await listPickableJobs(db.tx, 1000, new Date());
      expect(visibleNow.some((j) => j.DocumentId === b.id)).toBe(false);
      expect((await listPickableJobs(db.tx, 1000, new Date(BASE_TIME))).some((j) => j.DocumentId === b.id)).toBe(true);
    });
  });
});

describe.skipIf(!pool)('DB: Processing Monitor API (rollback ทุก test)', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    pwHash ||= await hashPassword(PW);
  });

  it('GET /processing/jobs: ทั้งหมดเฉพาะ Admin, ระบุ documentId ได้ทุก role ที่เห็นเอกสาร', async () => {
    await withRollback(pool!, async (db) => {
      const { users, app, as } = await setupUsers(db, true);
      const d = await addDoc(db.tx, users.sales.userId, 'po.pdf');
      await makeWorker(db, new TestClock(), [d.id]).runOnce();

      const all = await request(app).get('/api/processing/jobs').set(as('admin'));
      expect(all.status, JSON.stringify(all.body)).toBe(200);
      const row = (all.body.data as { id: string }[]).find((j) => j.id === d.jobNo);
      expect(row).toMatchObject({
        id: d.jobNo, documentId: d.documentNo, jobType: 'MASTER_DATA_MAPPING', status: 'COMPLETED', retryCount: 1,
        documentStatus: 'NEED_MAPPING', retryBlockedReason: 'Retry ได้เฉพาะงานที่ล้มเหลว',
      });
      expect((row as unknown as { logs: unknown[] }).logs.length).toBeGreaterThanOrEqual(3);

      for (const who of ['reviewer', 'approver', 'sales'] as const) {
        expect((await request(app).get('/api/processing/jobs').set(as(who))).status, who).toBe(403);
      }
      const own = await request(app).get('/api/processing/jobs').query({ documentId: d.documentNo }).set(as('sales'));
      expect(own.status).toBe(200);
      expect(own.body.data).toHaveLength(1);
      expect((await request(app).get('/api/processing/jobs').query({ documentId: d.documentNo }).set(as('sales2'))).status).toBe(404);
      const posting = await request(app).get('/api/processing/jobs').query({ documentId: d.documentNo, jobType: 'SAP_POSTING' }).set(as('approver'));
      expect(posting.status).toBe(200);
      expect(posting.body.data).toEqual([]);
      expect((await request(app).get('/api/processing/jobs').query({ documentId: 'bad' }).set(as('admin'))).status).toBe(400);
    });
  });

  it('POST /processing/jobs/:id/retry: Admin retry งาน FAILED ได้, role อื่น 403, งานที่ไม่ล้มเหลว / ยกเลิก = 409', async () => {
    await withRollback(pool!, async (db) => {
      const { users, app, as, actor } = await setupUsers(db, true);
      const d = await addDoc(db.tx, users.sales.userId, 'po-mock-fatal.pdf');
      await makeWorker(db, new TestClock(), [d.id]).runOnce();
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'ERROR', job: 'FAILED' });

      for (const who of ['reviewer', 'approver', 'sales'] as const) {
        expect((await request(app).post(`/api/processing/jobs/${d.jobNo}/retry`).set(as(who))).status, who).toBe(403);
      }
      const ok = await request(app).post(`/api/processing/jobs/${d.jobNo}/retry`).set(as('admin'));
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(await state(db.tx, d.id)).toMatchObject({ doc: 'QUEUED', job: 'QUEUED', attempts: 1, errorMessage: null });

      const again = await request(app).post(`/api/processing/jobs/${d.jobNo}/retry`).set(as('admin'));
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('RETRY_NOT_ALLOWED');

      await new DocumentService(db, new SettingsService(db)).cancel(actor('admin'), d.documentNo, 'ยกเลิก', META);
      const cancelled = await request(app).post(`/api/processing/jobs/${d.jobNo}/retry`).set(as('admin'));
      expect(cancelled.status).toBe(409);
      expect(cancelled.body.message).toContain('ยกเลิก');
      expect((await request(app).post('/api/processing/jobs/PST-0001/retry').set(as('admin'))).status).toBe(404);
      expect((await request(app).post('/api/processing/jobs/JOB-999999999/retry').set(as('admin'))).status).toBe(404);
    });
  });

  it('OC-10: งานของเอกสารที่ยกเลิกส่งเป็น CANCELLED ไม่ใช่ FAILED และไม่ใช่งานที่รออยู่', async () => {
    await withRollback(pool!, async (db) => {
      const { users, app, as, actor } = await setupUsers(db, true);
      const queued = await addDoc(db.tx, users.sales.userId, 'q.pdf');
      const failed = await addDoc(db.tx, users.sales.userId, 'po-mock-fatal.pdf');
      await makeWorker(db, new TestClock(), [failed.id]).runOnce();
      await new DocumentService(db, new SettingsService(db)).cancel(actor('admin'), queued.documentNo, 'ทดสอบ OC-10', META);

      const res = await request(app).get('/api/processing/jobs').set(as('admin'));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const rows = res.body.data as { id: string; status: string; jobType: string; documentStatus: string; retryBlockedReason?: string }[];
      const c = rows.find((j) => j.id === queued.jobNo);
      expect(c).toMatchObject({ status: 'CANCELLED', jobType: 'DOCUMENT_QUEUE', documentStatus: 'CANCELLED', retryBlockedReason: 'เอกสารถูกยกเลิกแล้ว Retry ไม่ได้' });
      expect(rows.find((j) => j.id === failed.jobNo)?.status).toBe('FAILED');
      // กฎแท็บของหน้า Monitor: Failed Jobs = FAILED, POSTING_UNKNOWN, RETRY_WAIT และงานที่รอ = QUEUED, RUNNING
      const mine = rows.filter((j) => j.id === queued.jobNo || j.id === failed.jobNo);
      expect(mine.filter((j) => ['FAILED', 'POSTING_UNKNOWN', 'RETRY_WAIT'].includes(j.status)).map((j) => j.id)).toEqual([failed.jobNo]);
      expect(mine.filter((j) => ['QUEUED', 'RUNNING'].includes(j.status))).toEqual([]);

      const own = await request(app).get('/api/processing/jobs').query({ documentId: queued.documentNo }).set(as('sales'));
      expect(own.body.data).toMatchObject([{ id: queued.jobNo, status: 'CANCELLED' }]);
    });
  });
});

/* ------------------------- สอง worker พร้อมกัน (commit จริง) ------------------------- */

async function cleanupCommitted(p: sql.ConnectionPool): Promise<number> {
  const r = await p.request().query<{ n: number }>(`
DECLARE @docs TABLE (DocumentId bigint PRIMARY KEY);
INSERT INTO @docs SELECT d.DocumentId FROM dbo.Documents d JOIN dbo.Users u ON u.UserId = d.UploadedByUserId WHERE u.Username LIKE 'zz[_]test[_]wk[_]c[_]%';
DELETE l FROM dbo.JobLogs l JOIN dbo.ProcessingQueue j ON j.JobId = l.JobId AND l.QueueType = 'PROCESSING' WHERE j.DocumentId IN (SELECT DocumentId FROM @docs);
DELETE FROM dbo.DocumentExtractions WHERE DocumentId IN (SELECT DocumentId FROM @docs);
DELETE FROM dbo.ProcessingQueue WHERE DocumentId IN (SELECT DocumentId FROM @docs);
DELETE FROM dbo.DocumentFiles WHERE DocumentId IN (SELECT DocumentId FROM @docs);
DELETE FROM dbo.Documents WHERE DocumentId IN (SELECT DocumentId FROM @docs);
DELETE FROM dbo.Users WHERE Username LIKE 'zz[_]test[_]wk[_]c[_]%';
SELECT COUNT(*) AS n FROM @docs;`);
  return r.recordset[0]!.n;
}

describe.skipIf(!pool)('DB: สอง worker พร้อมกัน (commit จริงแล้วลบทิ้ง)', { timeout: 120_000 }, () => {
  const N = 12;
  const dbs: Database[] = [];
  let userId = '';
  let docIds: string[] = [];

  beforeAll(async () => {
    await cleanupCommitted(pool!);
    const username = `${PREFIX}c_${rnd()}`;
    const u = await pool!.request().input('no', sql.VarChar(20), `ZZT-${rnd()}`).input('u', sql.VarChar(50), username)
      .query<{ UserId: string }>(`INSERT INTO dbo.Users (UserNo, Username, FullName, Email, Department, [Status], CreatedBy, UpdatedBy)
OUTPUT inserted.UserId VALUES (@no, @u, N'ทดสอบ worker', 'worker@test.local', 'Test', 'INACTIVE', 'test', 'test')`);
    userId = u.recordset[0]!.UserId;
    const tx = new sql.Transaction(pool!);
    await tx.begin();
    try {
      for (let i = 0; i < N; i += 1) docIds.push((await addDoc(tx, userId, `concurrent-${i}.pdf`)).id);
      await tx.commit();
    } catch (err) {
      await tx.rollback().catch(() => undefined);
      throw err;
    }
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await cleanupCommitted(pool);
      const left = await pool.request().query<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.Users WHERE Username LIKE 'zz[_]test[_]wk[_]c[_]%'`);
      expect(left.recordset[0]!.n).toBe(0);
    } finally {
      await Promise.all(dbs.map((d) => d.close()));
      await pool.close();
    }
  });

  it('worker จริงที่เปิดค้างอยู่ (นาฬิกาปัจจุบัน) ไม่เห็นงานของ test', async () => {
    const visible = await listPickableJobs(pool!, 1000, new Date());
    expect(visible.filter((j) => docIds.includes(j.DocumentId))).toEqual([]);
  });

  it(`สอง worker คนละ connection หยิบ ${N} งานพร้อมกัน: ไม่มีงานซ้ำ ครบทุกงาน Attempts = 1`, async () => {
    const clock = new TestClock();
    clock.advance(1);
    const workers = [0, 1].map((i) => {
      const database = new Database(config!);
      dbs.push(database);
      return makeWorker(new PoolDb(database), clock, docIds, { workerId: `concurrent-${i}`, provider: new MockAiProvider(20) });
    });
    const drain = async (w: ProcessingWorker) => {
      const got: string[] = [];
      for (;;) {
        const r = await w.runOnce();
        if (r.kind === 'idle') return got;
        got.push(r.documentId);
        expect(r.outcome).toBe('NEED_MAPPING');
      }
    };
    const [a, b] = await Promise.all(workers.map(drain));
    expect(a!.length + b!.length).toBe(N);
    expect(new Set([...a!, ...b!]).size).toBe(N);
    expect(a!.filter((id) => b!.includes(id))).toEqual([]);
    // ทั้งสองตัวได้งาน (หยิบสลับกันจริง ไม่ใช่ตัวเดียวทำหมด)
    expect(a!.length).toBeGreaterThan(0);
    expect(b!.length).toBeGreaterThan(0);

    for (const id of docIds) {
      expect(await state(pool!, id), id).toMatchObject({ doc: 'NEED_MAPPING', job: 'COMPLETED', attempts: 1, extractions: 1 });
    }
  });
});
