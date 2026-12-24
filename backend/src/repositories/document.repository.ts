import sql from 'mssql';
import type { Queryable } from '../config/db.js';
import { canTransition, type DocumentStatus } from '../domain/documentStatus.js';
import type { FileType } from '../domain/uploadPolicy.js';
import { AppError } from '../utils/errors.js';

/**
 * SQL ของ Documents, DocumentFiles และ ProcessingQueue
 * ownerId = สิทธิ์การมองเห็น: null = เห็นทุกเอกสาร, มีค่า = เห็นเฉพาะที่ UserId นั้นอัปโหลด (Sales)
 * ทุกฟังก์ชันที่อ่านเอกสารตาม DocumentNo ต้องรับ ownerId ห้ามมีทางอ่านโดยข้ามเงื่อนไขนี้
 */

export interface DocumentRow {
  DocumentId: string;
  DocumentNo: string;
  FileName: string;
  FileType: FileType;
  MimeType: string;
  FileSize: number;
  Sha256: Buffer;
  Status: DocumentStatus;
  CustomerNameFromDocument: string | null;
  CardCode: string | null;
  CustomerPo: string | null;
  DocumentTotal: number | null;
  AiConfidence: number | null;
  ProcessingTimeSec: number | null;
  SubmittedBy: string | null;
  SubmittedAt: Date | null;
  ApprovedBy: string | null;
  ApprovedAt: Date | null;
  RejectReason: string | null;
  ReturnReason: string | null;
  ErrorMessage: string | null;
  CancelReason: string | null;
  CancelledBy: string | null;
  CancelledAt: Date | null;
  UploadedByUserId: string;
  UploadedBy: string;
  UploadedAt: Date;
}

const SELECT_DOCUMENT = `
SELECT d.DocumentId, d.DocumentNo, d.FileName, d.FileType, d.MimeType, d.FileSize, d.Sha256, d.[Status],
       d.CustomerNameFromDocument, d.CardCode, d.CustomerPo, d.DocumentTotal, d.AiConfidence, d.ProcessingTimeSec,
       d.SubmittedBy, d.SubmittedAt, d.ApprovedBy, d.ApprovedAt, d.RejectReason, d.ReturnReason, d.ErrorMessage,
       d.CancelReason, d.CancelledBy, d.CancelledAt, d.UploadedByUserId, u.Username AS UploadedBy, d.UploadedAt
FROM dbo.Documents d
JOIN dbo.Users u ON u.UserId = d.UploadedByUserId`;

const OWNER_FILTER = '(@ownerId IS NULL OR d.UploadedByUserId = @ownerId)';

export async function findDocumentByNo(q: Queryable, documentNo: string, ownerId: string | null): Promise<DocumentRow | undefined> {
  const r = await q
    .request()
    .input('documentNo', sql.VarChar(20), documentNo)
    .input('ownerId', sql.BigInt, ownerId)
    .query<DocumentRow>(`${SELECT_DOCUMENT} WHERE d.DocumentNo = @documentNo AND ${OWNER_FILTER}`);
  return r.recordset[0];
}

/** ล็อกแถวเอกสารไว้จนจบ transaction (ใช้ก่อนเปลี่ยนสถานะ) */
export async function lockDocumentByNo(q: Queryable, documentNo: string, ownerId: string | null): Promise<DocumentRow | undefined> {
  const r = await q
    .request()
    .input('documentNo', sql.VarChar(20), documentNo)
    .input('ownerId', sql.BigInt, ownerId)
    .query<DocumentRow>(
      `${SELECT_DOCUMENT.replace('FROM dbo.Documents d', 'FROM dbo.Documents d WITH (UPDLOCK, ROWLOCK)')} WHERE d.DocumentNo = @documentNo AND ${OWNER_FILTER}`,
    );
  return r.recordset[0];
}

export async function findDocumentById(q: Queryable, documentId: string): Promise<DocumentRow | undefined> {
  const r = await q.request().input('id', sql.BigInt, documentId).query<DocumentRow>(`${SELECT_DOCUMENT} WHERE d.DocumentId = @id`);
  return r.recordset[0];
}

/**
 * เอกสารทั้งหมดที่ไฟล์ SHA256 ตรงกัน (ไม่กรองสิทธิ์ เพราะต้องใช้ตัดสินไฟล์ซ้ำทั้งระบบ)
 * เรียง: เอกสารที่ยังมีผล (ไม่ใช่ REJECTED หรือ CANCELLED) ก่อน แล้วล่าสุดก่อน
 */
export async function findDocumentsBySha256(q: Queryable, sha256: Buffer): Promise<DocumentRow[]> {
  const r = await q
    .request()
    .input('sha', sql.VarBinary(32), sha256)
    .query<DocumentRow>(`${SELECT_DOCUMENT} WHERE d.Sha256 = @sha
ORDER BY CASE WHEN d.[Status] IN ('REJECTED', 'CANCELLED') THEN 1 ELSE 0 END, d.UploadedAt DESC, d.DocumentId DESC`);
  return r.recordset;
}

export interface NewDocument {
  documentNo: string;
  fileName: string;
  fileType: FileType;
  mimeType: string;
  fileSize: number;
  sha256: Buffer;
  uploadedByUserId: string;
}

/** เอกสารใหม่เริ่มที่ NEW แล้วต้องเปลี่ยนเป็น QUEUED ใน transaction เดียวกัน (STATE_MACHINE ข้อ 3 #1) */
export async function insertDocument(q: Queryable, d: NewDocument): Promise<string> {
  const r = await q
    .request()
    .input('documentNo', sql.VarChar(20), d.documentNo)
    .input('fileName', sql.NVarChar(260), d.fileName)
    .input('fileType', sql.VarChar(4), d.fileType)
    .input('mimeType', sql.VarChar(50), d.mimeType)
    .input('fileSize', sql.Int, d.fileSize)
    .input('sha', sql.VarBinary(32), d.sha256)
    .input('uploadedBy', sql.BigInt, d.uploadedByUserId)
    .query<{ DocumentId: string }>(`
INSERT INTO dbo.Documents (DocumentNo, FileName, FileType, MimeType, FileSize, Sha256, [Status], UploadedByUserId)
OUTPUT inserted.DocumentId
VALUES (@documentNo, @fileName, @fileType, @mimeType, @fileSize, @sha, 'NEW', @uploadedBy);`);
  const id = r.recordset[0]?.DocumentId;
  if (!id) throw new Error('บันทึกเอกสารไม่สำเร็จ');
  return id;
}

export async function insertDocumentFile(q: Queryable, documentId: string, content: Buffer): Promise<void> {
  await q
    .request()
    .input('id', sql.BigInt, documentId)
    .input('content', sql.VarBinary(sql.MAX), content)
    .query('INSERT INTO dbo.DocumentFiles (DocumentId, Content) VALUES (@id, @content)');
}

/**
 * เปลี่ยนสถานะเอกสารตาม state machine เท่านั้น
 * UPDATE ... WHERE Status = @from ถ้าไม่มีผล 1 แถว แปลว่ามีคนเปลี่ยนไปก่อนแล้ว (STATE_MACHINE ข้อ 2)
 */
export async function transitionDocumentStatus(
  q: Queryable,
  documentId: string,
  from: DocumentStatus,
  to: DocumentStatus,
  opts: { clearError?: boolean; errorMessage?: string; cancel?: { reason: string; by: string } } = {},
): Promise<void> {
  if (!canTransition(from, to)) {
    throw AppError.conflict(`เปลี่ยนสถานะจาก ${from} เป็น ${to} ไม่ได้`, 'INVALID_STATUS_TRANSITION');
  }
  // CK_Documents_Cancel: CANCELLED ต้องมีเหตุผล ผู้ยกเลิก และเวลาเสมอ
  if ((to === 'CANCELLED') !== !!opts.cancel) throw new Error('เปลี่ยนเป็น CANCELLED ต้องส่ง cancel และส่งได้เฉพาะ CANCELLED');
  const req = q
    .request()
    .input('id', sql.BigInt, documentId)
    .input('from', sql.VarChar(20), from)
    .input('to', sql.VarChar(20), to);
  const set = ['[Status] = @to', 'UpdatedAt = SYSUTCDATETIME()'];
  if (opts.errorMessage !== undefined) {
    req.input('errorMessage', sql.NVarChar(1000), opts.errorMessage.slice(0, 1000));
    set.push('ErrorMessage = @errorMessage');
  } else if (opts.clearError) set.push('ErrorMessage = NULL');
  if (opts.cancel) {
    req.input('cancelReason', sql.NVarChar(500), opts.cancel.reason).input('cancelledBy', sql.VarChar(50), opts.cancel.by);
    set.push('CancelReason = @cancelReason', 'CancelledBy = @cancelledBy', 'CancelledAt = SYSUTCDATETIME()');
  }
  const r = await req.query(`UPDATE dbo.Documents SET ${set.join(', ')} WHERE DocumentId = @id AND [Status] = @from`);
  if (r.rowsAffected[0] !== 1) {
    throw AppError.conflict('สถานะเอกสารเปลี่ยนไปแล้ว กรุณารีเฟรชแล้วลองใหม่', 'STATUS_CHANGED');
  }
}

/* --------------------------------- ไฟล์ --------------------------------- */

/** ขนาดไฟล์ที่เก็บจริง (ไม่อ่านเนื้อไฟล์) undefined = ไม่มีไฟล์ */
export async function fileLength(q: Queryable, documentId: string): Promise<number | undefined> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .query<{ Len: number }>('SELECT CAST(DATALENGTH(Content) AS int) AS Len FROM dbo.DocumentFiles WHERE DocumentId = @id');
  return r.recordset[0]?.Len;
}

/** อ่านไฟล์ทีละช่วง (offset เริ่มที่ 0) เพื่อส่งเป็น stream โดยไม่ต้องโหลดทั้งไฟล์เข้าหน่วยความจำ */
export async function readFileChunk(q: Queryable, documentId: string, offset: number, length: number): Promise<Buffer> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .input('start', sql.BigInt, offset + 1)
    .input('len', sql.Int, length)
    .query<{ Chunk: Buffer | null }>('SELECT SUBSTRING(Content, @start, @len) AS Chunk FROM dbo.DocumentFiles WHERE DocumentId = @id');
  const chunk = r.recordset[0]?.Chunk;
  if (!chunk) throw new Error('อ่านไฟล์ไม่สำเร็จ');
  return chunk;
}

/* --------------------------------- รายการ -------------------------------- */

export const DOCUMENT_SORT_FIELDS = {
  id: 'd.DocumentNo',
  fileName: 'd.FileName',
  customerPo: 'd.CustomerPo',
  customerName: 'd.CustomerNameFromDocument',
  fileSize: 'd.FileSize',
  uploadedBy: 'u.Username',
  uploadedAt: 'd.UploadedAt',
  processingTimeSec: 'd.ProcessingTimeSec',
  status: 'd.[Status]',
} as const;

export type DocumentSortField = keyof typeof DOCUMENT_SORT_FIELDS;

export interface DocumentFilter {
  ownerId: string | null;
  statuses?: DocumentStatus[];
  /** ใช้เมื่อไม่ได้ระบุ statuses: ซ่อนสถานะเหล่านี้ (เช่น CANCELLED) */
  excludeStatuses?: readonly DocumentStatus[];
  customerId?: string;
  /** UTC ตั้งแต่ (รวม) */
  fromUtc?: Date;
  /** UTC ก่อน (ไม่รวม) */
  toUtc?: Date;
  search?: string;
  sortField: DocumentSortField;
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

/** ใช้กับ LIKE ... ESCAPE '\' */
export const escapeLike = (v: string) => v.replace(/[\\%_[]/g, (c) => `\\${c}`);

export async function listDocuments(q: Queryable, f: DocumentFilter): Promise<{ rows: DocumentRow[]; total: number }> {
  const where = [OWNER_FILTER];
  const bind = (req: sql.Request) => {
    req.input('ownerId', sql.BigInt, f.ownerId);
    if (f.statuses?.length) f.statuses.forEach((s, i) => req.input(`s${i}`, sql.VarChar(20), s));
    else f.excludeStatuses?.forEach((s, i) => req.input(`x${i}`, sql.VarChar(20), s));
    if (f.customerId) req.input('cardCode', sql.NVarChar(15), f.customerId);
    if (f.fromUtc) req.input('fromUtc', sql.DateTime2(3), f.fromUtc);
    if (f.toUtc) req.input('toUtc', sql.DateTime2(3), f.toUtc);
    if (f.search) req.input('search', sql.NVarChar(210), `%${escapeLike(f.search)}%`);
    return req;
  };
  if (f.statuses?.length) where.push(`d.[Status] IN (${f.statuses.map((_, i) => `@s${i}`).join(', ')})`);
  else if (f.excludeStatuses?.length) where.push(`d.[Status] NOT IN (${f.excludeStatuses.map((_, i) => `@x${i}`).join(', ')})`);
  if (f.customerId) where.push('d.CardCode = @cardCode');
  if (f.fromUtc) where.push('d.UploadedAt >= @fromUtc');
  if (f.toUtc) where.push('d.UploadedAt < @toUtc');
  if (f.search) {
    where.push(`(d.DocumentNo LIKE @search ESCAPE '\\' OR d.FileName LIKE @search ESCAPE '\\'
      OR d.CustomerPo LIKE @search ESCAPE '\\' OR d.CustomerNameFromDocument LIKE @search ESCAPE '\\')`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  // คอลัมน์เรียงมาจาก whitelist เท่านั้น ไม่ต่อ string จากผู้ใช้
  const orderBy = `${DOCUMENT_SORT_FIELDS[f.sortField]} ${f.sortOrder === 'asc' ? 'ASC' : 'DESC'}, d.DocumentId ${f.sortOrder === 'asc' ? 'ASC' : 'DESC'}`;

  const count = await bind(q.request()).query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM dbo.Documents d JOIN dbo.Users u ON u.UserId = d.UploadedByUserId ${whereSql}`,
  );
  const total = count.recordset[0]?.n ?? 0;
  if (total === 0) return { rows: [], total };

  const r = await bind(q.request())
    .input('skip', sql.Int, (f.page - 1) * f.pageSize)
    .input('take', sql.Int, f.pageSize)
    .query<DocumentRow>(`${SELECT_DOCUMENT} ${whereSql} ORDER BY ${orderBy} OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY`);
  return { rows: r.recordset, total };
}

/* ------------------------------ ProcessingQueue ----------------------------- */

export type JobType = 'DOCUMENT_QUEUE' | 'AI_EXTRACTION' | 'MASTER_DATA_MAPPING' | 'VALIDATION';
export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'RETRY_WAIT' | 'CANCELLED';

/** งานที่ worker หยิบได้ (BE-5 ต้องหยิบผ่าน listPickableJobs เท่านั้น) */
export const PICKABLE_JOB_STATUSES: readonly JobStatus[] = ['QUEUED', 'RETRY_WAIT'];
/** งานที่ยังค้าง (ตรงกับ UQ_ProcessingQueue_ActivePerDocument) */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = ['QUEUED', 'RUNNING', 'RETRY_WAIT'];

export interface JobRow {
  JobId: string;
  JobNo: string;
  JobType: JobType;
  Status: JobStatus;
  Attempts: number;
}

export async function insertProcessingJob(q: Queryable, j: { jobNo: string; documentId: string; jobType: JobType }): Promise<void> {
  await q
    .request()
    .input('jobNo', sql.VarChar(20), j.jobNo)
    .input('id', sql.BigInt, j.documentId)
    .input('jobType', sql.VarChar(25), j.jobType)
    .query(`INSERT INTO dbo.ProcessingQueue (JobNo, DocumentId, JobType, [Status]) VALUES (@jobNo, @id, @jobType, 'QUEUED')`);
}

export async function latestJobOfDocument(q: Queryable, documentId: string): Promise<JobRow | undefined> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .query<JobRow>(`SELECT TOP (1) JobId, JobNo, JobType, [Status], Attempts FROM dbo.ProcessingQueue WITH (UPDLOCK, ROWLOCK)
WHERE DocumentId = @id ORDER BY JobId DESC`);
  return r.recordset[0];
}

/** งานที่ล้มเหลวกลับเข้าคิว ใช้แถวเดิม (Attempts นับโดย worker ทุกครั้งที่หยิบงาน) */
export async function requeueFailedJob(q: Queryable, jobId: string): Promise<boolean> {
  const r = await q.request().input('jobId', sql.BigInt, jobId).query(`UPDATE dbo.ProcessingQueue
SET [Status] = 'QUEUED', NextRunAt = SYSUTCDATETIME(), ErrorMessage = NULL, LockedBy = NULL, LockedUntil = NULL,
    StartedAt = NULL, CompletedAt = NULL
WHERE JobId = @jobId AND [Status] = 'FAILED'`);
  return r.rowsAffected[0] === 1;
}

/** งานที่รอ retry ให้ทำทันทีในรอบถัดไปของ worker (ไม่เปลี่ยนสถานะ) STATE_MACHINE ข้อ 3 ท้ายตาราง Retry */
export async function runWaitingJobNow(q: Queryable, documentId: string): Promise<boolean> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .query(`UPDATE dbo.ProcessingQueue SET NextRunAt = SYSUTCDATETIME() WHERE DocumentId = @id AND [Status] = 'RETRY_WAIT'`);
  return (r.rowsAffected[0] ?? 0) > 0;
}

/**
 * ยกเลิกงานที่ค้างของเอกสาร (QUEUED, RUNNING, RETRY_WAIT → CANCELLED) และปล่อย lock
 * worker ที่กำลังทำงาน RUNNING อยู่จะเปลี่ยนสถานะเอกสารต่อไม่ได้ เพราะ UPDATE ... WHERE Status = @from ไม่ตรงแล้ว
 * คืนจำนวนงานที่ยกเลิก
 */
export async function cancelActiveJobs(q: Queryable, documentId: string, message: string): Promise<number> {
  const r = await q
    .request()
    .input('id', sql.BigInt, documentId)
    .input('msg', sql.NVarChar(1000), message.slice(0, 1000))
    .query(`UPDATE dbo.ProcessingQueue
SET [Status] = 'CANCELLED', CompletedAt = SYSUTCDATETIME(), ErrorMessage = @msg, LockedBy = NULL, LockedUntil = NULL
WHERE DocumentId = @id AND [Status] IN (${ACTIVE_JOB_STATUSES.map((s) => `'${s}'`).join(', ')})`);
  return r.rowsAffected[0] ?? 0;
}

export interface PickableJobRow extends JobRow {
  DocumentId: string;
  DocumentNo: string;
}

/**
 * เงื่อนไขงานที่ worker หยิบได้ ใช้ทั้ง listPickableJobs และ claimNextJob (processing.repository.ts)
 * เฉพาะ QUEUED หรือ RETRY_WAIT ที่ NextRunAt ผ่านแล้ว และเอกสารต้องไม่ CANCELLED (กันซ้ำอีกชั้น เผื่อมีงานที่ยังไม่ถูกยกเลิก)
 * ต้อง bind @now = เวลาของ worker
 */
export const PICKABLE_JOB_WHERE = `j.[Status] IN (${PICKABLE_JOB_STATUSES.map((s) => `'${s}'`).join(', ')}) AND j.NextRunAt <= @now
  AND EXISTS (SELECT 1 FROM dbo.Documents dx WHERE dx.DocumentId = j.DocumentId AND dx.[Status] <> 'CANCELLED')`;

/** งานที่ถึงเวลาทำ เก่าสุดก่อน (อ่านอย่างเดียว ไม่ lock) worker หยิบงานจริงด้วย claimNextJob */
export async function listPickableJobs(q: Queryable, limit = 10, now: Date = new Date()): Promise<PickableJobRow[]> {
  const r = await q.request().input('limit', sql.Int, limit).input('now', sql.DateTime2(3), now).query<PickableJobRow>(`
SELECT TOP (@limit) j.JobId, j.JobNo, j.JobType, j.[Status], j.Attempts, j.DocumentId, d.DocumentNo
FROM dbo.ProcessingQueue j
JOIN dbo.Documents d ON d.DocumentId = j.DocumentId
WHERE ${PICKABLE_JOB_WHERE}
ORDER BY j.NextRunAt, j.JobId`);
  return r.recordset;
}
