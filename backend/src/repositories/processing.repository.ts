import sql from 'mssql';
import type { Queryable } from '../config/db.js';
import type { DocumentStatus } from '../domain/documentStatus.js';
import type { SourceKind } from '../domain/extraction.js';
import type { FileType } from '../domain/uploadPolicy.js';
import { PICKABLE_JOB_WHERE, type JobStatus, type JobType } from './document.repository.js';

/**
 * SQL ของ Processing Worker และหน้า Processing Monitor (BE-5)
 * เวลาทั้งหมดของ worker มาจาก @now ที่ worker ส่งมา (test ใช้นาฬิกาของตัวเองได้ และ worker จริงจึงไม่เห็นงานของ test)
 * การเปลี่ยน Documents.Status ยังต้องผ่าน transitionDocumentStatus() ใน document.repository.ts เท่านั้น
 */

export interface ClaimedJob {
  JobId: string;
  JobNo: string;
  JobType: JobType;
  DocumentId: string;
  Attempts: number;
  /** สถานะงานก่อนหยิบ (QUEUED หรือ RETRY_WAIT) */
  PreviousStatus: JobStatus;
}

/** จำกัดให้หยิบ/กู้เฉพาะเอกสารเหล่านี้ (ใช้ใน test เพื่อไม่แตะเอกสารอื่น) */
export type DocumentScope = readonly string[] | undefined;

function bindScope(req: sql.Request, scope: DocumentScope): string {
  if (!scope) return '';
  if (scope.length === 0) return ' AND 1 = 0';
  scope.forEach((id, i) => req.input(`scope${i}`, sql.BigInt, id));
  return ` AND j.DocumentId IN (${scope.map((_, i) => `@scope${i}`).join(', ')})`;
}

/**
 * เงื่อนไขเดียวกับ PICKABLE_JOB_WHERE แต่ lock แถวเอกสารด้วย (UPDLOCK, READPAST)
 * เอกสารที่กำลังถูกยกเลิกอยู่ (DocumentService.cancel ถือ lock) จะถูกข้าม ไม่รอกันจน deadlock
 */
const CLAIM_WHERE = PICKABLE_JOB_WHERE.replace('FROM dbo.Documents dx WHERE', 'FROM dbo.Documents dx WITH (UPDLOCK, READPAST, ROWLOCK) WHERE');
if (CLAIM_WHERE === PICKABLE_JOB_WHERE) throw new Error('CLAIM_WHERE: รูปแบบ PICKABLE_JOB_WHERE เปลี่ยนไป');

/**
 * หยิบงานถัดไปหนึ่งงานแบบ atomic: UPDATE ... OUTPUT บน CTE ที่อ่านด้วย UPDLOCK, READPAST, ROWLOCK
 * worker สองตัวที่หยิบพร้อมกันจะข้ามแถวที่อีกตัว lock อยู่ จึงไม่ได้งานซ้ำ
 * นับ Attempts ทุกครั้งที่หยิบ (รวมรอบที่ worker ตายกลางงาน) ต้องเรียกใน transaction เดียวกับการเปลี่ยนสถานะเอกสาร
 */
export async function claimNextJob(
  q: Queryable,
  p: { workerId: string; now: Date; leaseSeconds: number; scope?: DocumentScope },
): Promise<ClaimedJob | undefined> {
  const req = q
    .request()
    .input('worker', sql.VarChar(100), p.workerId)
    .input('now', sql.DateTime2(3), p.now)
    .input('lease', sql.Int, p.leaseSeconds);
  const scopeSql = bindScope(req, p.scope);
  const r = await req.query<ClaimedJob>(`
WITH nextJob AS (
  SELECT TOP (1) j.JobId, j.JobNo, j.JobType, j.DocumentId, j.[Status], j.Attempts, j.LockedBy, j.LockedUntil, j.StartedAt,
         j.CompletedAt, j.ErrorMessage
  FROM dbo.ProcessingQueue j WITH (UPDLOCK, READPAST, ROWLOCK)
  WHERE ${CLAIM_WHERE}${scopeSql}
  ORDER BY j.NextRunAt, j.JobId
)
UPDATE nextJob
SET [Status] = 'RUNNING', Attempts = Attempts + 1, LockedBy = @worker, LockedUntil = DATEADD(second, @lease, @now),
    StartedAt = @now, CompletedAt = NULL, ErrorMessage = NULL
OUTPUT inserted.JobId, inserted.JobNo, inserted.JobType, inserted.DocumentId, inserted.Attempts, deleted.[Status] AS PreviousStatus;`);
  return r.recordset[0];
}

/** ต่ออายุ lock ระหว่างทำงาน คืน false = เสีย lock แล้ว (ถูกยกเลิก หรือถูกกู้คืนไปเพราะหมดอายุ) */
export async function renewLease(q: Queryable, p: { jobId: string; workerId: string; now: Date; leaseSeconds: number }): Promise<boolean> {
  const r = await q
    .request()
    .input('jobId', sql.BigInt, p.jobId)
    .input('worker', sql.VarChar(100), p.workerId)
    .input('now', sql.DateTime2(3), p.now)
    .input('lease', sql.Int, p.leaseSeconds)
    .query(`UPDATE dbo.ProcessingQueue SET LockedUntil = DATEADD(second, @lease, @now)
WHERE JobId = @jobId AND [Status] = 'RUNNING' AND LockedBy = @worker`);
  return r.rowsAffected[0] === 1;
}

export interface RunningJobState {
  JobStatus: JobStatus;
  LockedBy: string | null;
  StartedAt: Date | null;
  DocumentStatus: DocumentStatus;
}

/**
 * ล็อกงานและเอกสาร (UPDLOCK) ก่อนบันทึกผล ต้องเรียกใน transaction เดียวกับการเขียนผล
 * ผู้เรียกต้องตรวจว่างานยัง RUNNING, LockedBy เป็นของตัวเอง และเอกสารไม่ CANCELLED ก่อนเขียนอะไร
 * ลำดับ lock: Documents ก่อน ProcessingQueue (ตรงกับ DocumentService.cancel) เพื่อไม่ให้ deadlock
 */
export async function lockRunningJob(q: Queryable, jobId: string): Promise<RunningJobState | undefined> {
  const r = await q.request().input('jobId', sql.BigInt, jobId).query<RunningJobState>(`
DECLARE @doc bigint = (SELECT DocumentId FROM dbo.ProcessingQueue WHERE JobId = @jobId);
DECLARE @docStatus varchar(20) = (SELECT [Status] FROM dbo.Documents WITH (UPDLOCK, ROWLOCK) WHERE DocumentId = @doc);
SELECT j.[Status] AS JobStatus, j.LockedBy, j.StartedAt, @docStatus AS DocumentStatus
FROM dbo.ProcessingQueue j WITH (UPDLOCK, ROWLOCK) WHERE j.JobId = @jobId;`);
  return r.recordset[0];
}

export async function setJobType(q: Queryable, jobId: string, jobType: JobType): Promise<void> {
  await q.request().input('jobId', sql.BigInt, jobId).input('t', sql.VarChar(25), jobType).query('UPDATE dbo.ProcessingQueue SET JobType = @t WHERE JobId = @jobId');
}

/** ปิดงาน (COMPLETED หรือ FAILED) และปล่อย lock */
export async function finishJob(q: Queryable, p: { jobId: string; status: 'COMPLETED' | 'FAILED'; now: Date; errorMessage?: string }): Promise<void> {
  await q
    .request()
    .input('jobId', sql.BigInt, p.jobId)
    .input('status', sql.VarChar(15), p.status)
    .input('now', sql.DateTime2(3), p.now)
    .input('err', sql.NVarChar(1000), p.errorMessage?.slice(0, 1000) ?? null)
    .query(`UPDATE dbo.ProcessingQueue SET [Status] = @status, CompletedAt = @now, ErrorMessage = @err, LockedBy = NULL, LockedUntil = NULL
WHERE JobId = @jobId`);
}

/** รอ retry: ปล่อย lock และตั้ง NextRunAt */
export async function scheduleRetry(q: Queryable, p: { jobId: string; nextRunAt: Date; errorMessage: string }): Promise<void> {
  await q
    .request()
    .input('jobId', sql.BigInt, p.jobId)
    .input('next', sql.DateTime2(3), p.nextRunAt)
    .input('err', sql.NVarChar(1000), p.errorMessage.slice(0, 1000))
    .query(`UPDATE dbo.ProcessingQueue SET [Status] = 'RETRY_WAIT', NextRunAt = @next, ErrorMessage = @err, LockedBy = NULL, LockedUntil = NULL
WHERE JobId = @jobId`);
}

/** กลับเข้าคิว (กู้งานที่ worker ตาย) Attempts ไม่ลด */
export async function requeueJob(q: Queryable, p: { jobId: string; now: Date; errorMessage: string }): Promise<void> {
  await q
    .request()
    .input('jobId', sql.BigInt, p.jobId)
    .input('now', sql.DateTime2(3), p.now)
    .input('err', sql.NVarChar(1000), p.errorMessage.slice(0, 1000))
    .query(`UPDATE dbo.ProcessingQueue SET [Status] = 'QUEUED', NextRunAt = @now, ErrorMessage = @err, LockedBy = NULL, LockedUntil = NULL,
    StartedAt = NULL WHERE JobId = @jobId`);
}

export interface ExpiredJob {
  JobId: string;
  JobNo: string;
  DocumentId: string;
  Attempts: number;
  LockedBy: string | null;
  DocumentStatus: DocumentStatus;
}

/**
 * งาน RUNNING ที่ lock หมดอายุ (worker ตายหรือค้าง) ล็อกไว้จนจบ transaction ข้ามแถวที่คนอื่นกำลังกู้อยู่ (READPAST)
 */
export async function lockExpiredJobs(q: Queryable, p: { now: Date; limit: number; scope?: DocumentScope }): Promise<ExpiredJob[]> {
  const req = q.request().input('now', sql.DateTime2(3), p.now).input('limit', sql.Int, p.limit);
  const scopeSql = bindScope(req, p.scope);
  const r = await req.query<ExpiredJob>(`
SELECT TOP (@limit) j.JobId, j.JobNo, j.DocumentId, j.Attempts, j.LockedBy, d.[Status] AS DocumentStatus
FROM dbo.ProcessingQueue j WITH (UPDLOCK, READPAST, ROWLOCK)
JOIN dbo.Documents d WITH (UPDLOCK, READPAST, ROWLOCK) ON d.DocumentId = j.DocumentId
WHERE j.[Status] = 'RUNNING' AND j.LockedUntil < @now${scopeSql}
ORDER BY j.LockedUntil, j.JobId`);
  return r.recordset;
}

/* ------------------------------- เอกสาร ------------------------------- */

export interface JobDocument {
  DocumentId: string;
  DocumentNo: string;
  FileName: string;
  FileType: FileType;
  MimeType: string;
  Status: DocumentStatus;
}

export async function readJobDocument(q: Queryable, documentId: string): Promise<(JobDocument & { Content: Buffer }) | undefined> {
  const r = await q.request().input('id', sql.BigInt, documentId).query<JobDocument & { Content: Buffer }>(`
SELECT d.DocumentId, d.DocumentNo, d.FileName, d.FileType, d.MimeType, d.[Status], f.Content
FROM dbo.Documents d JOIN dbo.DocumentFiles f ON f.DocumentId = d.DocumentId WHERE d.DocumentId = @id`);
  return r.recordset[0];
}

/** ค่าจากผลอ่านที่แสดงในหน้า Documents (CustomerNameFromDocument ใช้เป็น key ของ mapping) */
export async function updateDocumentFromExtraction(
  q: Queryable,
  p: { documentId: string; customerName: string | null; taxId: string | null; customerPo: string | null; total: number | null; confidence: number; processingTimeSec: number },
): Promise<void> {
  await q
    .request()
    .input('id', sql.BigInt, p.documentId)
    .input('name', sql.NVarChar(200), p.customerName)
    .input('tax', sql.VarChar(20), p.taxId)
    .input('po', sql.NVarChar(100), p.customerPo)
    .input('total', sql.Decimal(19, 4), p.total)
    .input('conf', sql.Decimal(5, 2), p.confidence)
    .input('sec', sql.Int, p.processingTimeSec)
    .query(`UPDATE dbo.Documents SET CustomerNameFromDocument = @name, CustomerTaxIdFromDocument = @tax, CustomerPo = @po,
    DocumentTotal = @total, AiConfidence = @conf, ProcessingTimeSec = @sec, UpdatedAt = SYSUTCDATETIME()
WHERE DocumentId = @id`);
}

export async function setProcessingTime(q: Queryable, documentId: string, seconds: number): Promise<void> {
  await q.request().input('id', sql.BigInt, documentId).input('sec', sql.Int, seconds).query('UPDATE dbo.Documents SET ProcessingTimeSec = @sec WHERE DocumentId = @id');
}

/* ---------------------------- DocumentExtractions ---------------------------- */

export interface NewExtraction {
  documentId: string;
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  sourceKind: SourceKind;
  extractedText: string | null;
  rawResponse: string | null;
  parsedJson: string | null;
  schemaValid: boolean;
  confidence: number | null;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  durationMs: number;
  errorMessage: string | null;
}

/** AttemptNo = ลำดับถัดไปของเอกสาร (ต้องเรียกใน transaction ที่ lock เอกสารแล้ว) */
export async function insertExtraction(q: Queryable, e: NewExtraction): Promise<string> {
  const r = await q
    .request()
    .input('id', sql.BigInt, e.documentId)
    .input('provider', sql.VarChar(30), e.provider)
    .input('model', sql.VarChar(100), e.model)
    .input('prompt', sql.VarChar(20), e.promptVersion)
    .input('schema', sql.VarChar(20), e.schemaVersion)
    .input('kind', sql.VarChar(10), e.sourceKind)
    .input('text', sql.NVarChar(sql.MAX), e.extractedText)
    .input('raw', sql.NVarChar(sql.MAX), e.rawResponse)
    .input('parsed', sql.NVarChar(sql.MAX), e.parsedJson)
    .input('valid', sql.Bit, e.schemaValid)
    .input('conf', sql.Decimal(5, 2), e.confidence)
    .input('inTok', sql.Int, e.inputTokens ?? null)
    .input('outTok', sql.Int, e.outputTokens ?? null)
    .input('cost', sql.Decimal(12, 6), e.estimatedCostUsd ?? null)
    .input('ms', sql.Int, e.durationMs)
    .input('err', sql.NVarChar(1000), e.errorMessage?.slice(0, 1000) ?? null)
    .query<{ ExtractionId: string }>(`
INSERT INTO dbo.DocumentExtractions (DocumentId, AttemptNo, Provider, Model, PromptVersion, SchemaVersion, SourceKind, ExtractedText,
    RawResponse, ParsedJson, SchemaValid, Confidence, InputTokens, OutputTokens, EstimatedCostUsd, DurationMs, ErrorMessage)
OUTPUT inserted.ExtractionId
VALUES (@id, (SELECT ISNULL(MAX(AttemptNo), 0) + 1 FROM dbo.DocumentExtractions WITH (UPDLOCK, HOLDLOCK) WHERE DocumentId = @id),
    @provider, @model, @prompt, @schema, @kind, @text, @raw, @parsed, @valid, @conf, @inTok, @outTok, @cost, @ms, @err);`);
  return r.recordset[0]!.ExtractionId;
}

export interface ValidExtraction {
  ExtractionId: string;
  Provider: string;
  ParsedJson: string;
}

/** ผลอ่านล่าสุดที่ผ่าน schema (ใช้ซ้ำเมื่อกู้งานหรือ retry ขั้นหลัง AI ไม่เรียก AI ซ้ำ STATE_MACHINE #13) */
export async function latestValidExtraction(q: Queryable, documentId: string, schemaVersion: string): Promise<ValidExtraction | undefined> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .input('schema', sql.VarChar(20), schemaVersion)
    .query<ValidExtraction>(`SELECT TOP (1) ExtractionId, Provider, ParsedJson FROM dbo.DocumentExtractions
WHERE DocumentId = @id AND SchemaValid = 1 AND SchemaVersion = @schema ORDER BY AttemptNo DESC`);
  return r.recordset[0];
}

/* --------------------------------- JobLogs --------------------------------- */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export async function insertJobLog(q: Queryable, jobId: string, level: LogLevel, message: string): Promise<void> {
  await q
    .request()
    .input('jobId', sql.BigInt, jobId)
    .input('level', sql.VarChar(5), level)
    .input('msg', sql.NVarChar(1000), message.slice(0, 1000))
    .query(`INSERT INTO dbo.JobLogs (QueueType, JobId, [Level], [Message]) VALUES ('PROCESSING', @jobId, @level, @msg)`);
}

/* ---------------------------- Processing Monitor ---------------------------- */

export interface MonitorJobRow {
  JobId: string;
  JobNo: string;
  JobType: JobType;
  Status: JobStatus;
  Attempts: number;
  StartedAt: Date | null;
  CompletedAt: Date | null;
  ErrorMessage: string | null;
  DocumentId: string;
  DocumentNo: string;
  DocumentStatus: DocumentStatus;
  /** งานล่าสุดของเอกสารหรือไม่ (Retry ได้เฉพาะงานล่าสุด) */
  IsLatest: boolean;
}

export interface JobLogRow {
  JobId: string;
  Level: LogLevel;
  Message: string;
  LoggedAt: Date;
}

/** งานล่าสุดก่อน จำกัด limit รายการ (API_CONTRACT ข้อ 5 #14) documentId = เฉพาะงานของเอกสารนั้น */
export async function listMonitorJobs(q: Queryable, p: { limit: number; documentId?: string; jobNo?: string }): Promise<MonitorJobRow[]> {
  const req = q.request().input('limit', sql.Int, p.limit);
  const where: string[] = [];
  if (p.documentId) {
    req.input('doc', sql.BigInt, p.documentId);
    where.push('j.DocumentId = @doc');
  }
  if (p.jobNo) {
    req.input('jobNo', sql.VarChar(20), p.jobNo);
    where.push('j.JobNo = @jobNo');
  }
  const r = await req.query<MonitorJobRow>(`
SELECT TOP (@limit) j.JobId, j.JobNo, j.JobType, j.[Status], j.Attempts, j.StartedAt, j.CompletedAt, j.ErrorMessage,
       j.DocumentId, d.DocumentNo, d.[Status] AS DocumentStatus,
       CAST(CASE WHEN j.JobId = (SELECT MAX(x.JobId) FROM dbo.ProcessingQueue x WHERE x.DocumentId = j.DocumentId) THEN 1 ELSE 0 END AS bit) AS IsLatest
FROM dbo.ProcessingQueue j
JOIN dbo.Documents d ON d.DocumentId = j.DocumentId
${where.length ? `WHERE ${where.join(' AND ')}` : ''}
ORDER BY j.JobId DESC`);
  return r.recordset;
}

/** log ของงานที่ระบุ (ไม่เกิน 50 รายการล่าสุดต่องาน) */
export async function listJobLogs(q: Queryable, jobIds: readonly string[]): Promise<JobLogRow[]> {
  if (jobIds.length === 0) return [];
  // ส่ง id เป็น JSON array ก้อนเดียว ไม่ติดเพดาน 2100 parameter
  const r = await q.request().input('ids', sql.NVarChar(sql.MAX), JSON.stringify(jobIds.map(Number))).query<JobLogRow>(`
SELECT JobId, [Level], [Message], LoggedAt FROM (
  SELECT l.JobId, l.[Level], l.[Message], l.LoggedAt, l.JobLogId,
         ROW_NUMBER() OVER (PARTITION BY l.JobId ORDER BY l.JobLogId DESC) AS rn
  FROM dbo.JobLogs l
  WHERE l.QueueType = 'PROCESSING' AND l.JobId IN (SELECT CAST([value] AS bigint) FROM OPENJSON(@ids))
) x WHERE rn <= 50
ORDER BY JobId, JobLogId`);
  return r.recordset;
}
