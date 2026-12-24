import { createHash } from 'node:crypto';
import type { Db, Queryable } from '../config/db.js';
import { isUniqueViolation } from '../config/db.js';
import {
  ADMIN_CANCELLABLE_STATUSES,
  HIDDEN_BY_DEFAULT_STATUSES,
  isReuploadable,
  RETRYABLE_STATUSES,
  SALES_CANCELLABLE_STATUSES,
  type DocumentStatus,
} from '../domain/documentStatus.js';
import { hasPermission } from '../domain/permissions.js';
import { inspectUpload, type FileType, type IncomingFile } from '../domain/uploadPolicy.js';
import { insertAudit, type AuditEntry } from '../repositories/audit.repository.js';
import { nextDocumentNo, nextJobNo } from '../repositories/counter.repository.js';
import {
  cancelActiveJobs,
  fileLength,
  findDocumentById,
  findDocumentByNo,
  findDocumentsBySha256,
  insertDocument,
  insertDocumentFile,
  insertProcessingJob,
  latestJobOfDocument,
  listDocuments,
  lockDocumentByNo,
  readFileChunk,
  requeueFailedJob,
  runWaitingJobNow,
  transitionDocumentStatus,
  type DocumentFilter,
  type DocumentRow,
} from '../repositories/document.repository.js';
import type { AuthContext } from '../types/express.js';
import type { Paginated } from '../types/api.js';
import { AppError } from '../utils/errors.js';
import type { RequestMeta } from './auth.service.js';
import type { SettingsService } from './settings.service.js';

/** PoDocument ใน frontend/src/types/document.ts (ค่าที่ไม่มีจะไม่ส่ง field) */
export interface PoDocumentDto {
  id: string;
  fileName: string;
  fileType: FileType;
  fileSize: number;
  sha256: string;
  customerPo?: string;
  customerId?: string;
  customerName?: string;
  uploadedBy: string;
  uploadedAt: string;
  status: DocumentStatus;
  processingTimeSec?: number;
  aiConfidence?: number;
  documentTotal?: number;
  submittedBy?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectReason?: string;
  returnReason?: string;
  errorMessage?: string;
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
}

/** ผลของ by-hash เมื่อไฟล์ซ้ำเป็นของผู้อื่นที่ผู้เรียกไม่มีสิทธิ์เห็น (API_CONTRACT.md ข้อ 2 Documents) */
export interface DuplicateHint {
  id: string;
  status: DocumentStatus;
}

export type DocumentListQuery = Omit<DocumentFilter, 'ownerId'>;

/**
 * สิทธิ์การมองเห็นเอกสาร: null = ทุกเอกสาร, userId = เฉพาะที่ตัวเองอัปโหลด
 * Sales ไม่มี documents.viewAll จึงได้ userId ของตัวเองเสมอ ใช้กับทุก endpoint ที่อ่านเอกสารหรือไฟล์
 */
export function documentScope(actor: Pick<AuthContext, 'role' | 'userId'>): string | null {
  return hasPermission(actor.role, 'documents.viewAll') ? null : actor.userId;
}

const iso = (d: Date | null) => (d ? d.toISOString() : undefined);

export function toDocumentDto(r: DocumentRow): PoDocumentDto {
  const dto: PoDocumentDto = {
    id: r.DocumentNo,
    fileName: r.FileName,
    fileType: r.FileType,
    fileSize: r.FileSize,
    sha256: r.Sha256.toString('hex'),
    uploadedBy: r.UploadedBy,
    uploadedAt: r.UploadedAt.toISOString(),
    status: r.Status,
  };
  const optional: Partial<PoDocumentDto> = {
    customerPo: r.CustomerPo ?? undefined,
    customerId: r.CardCode ?? undefined,
    customerName: r.CustomerNameFromDocument ?? undefined,
    processingTimeSec: r.ProcessingTimeSec ?? undefined,
    aiConfidence: r.AiConfidence ?? undefined,
    documentTotal: r.DocumentTotal ?? undefined,
    submittedBy: r.SubmittedBy ?? undefined,
    submittedAt: iso(r.SubmittedAt),
    approvedBy: r.ApprovedBy ?? undefined,
    approvedAt: iso(r.ApprovedAt),
    rejectReason: r.RejectReason ?? undefined,
    returnReason: r.ReturnReason ?? undefined,
    errorMessage: r.ErrorMessage ?? undefined,
    cancelReason: r.CancelReason ?? undefined,
    cancelledBy: r.CancelledBy ?? undefined,
    cancelledAt: iso(r.CancelledAt),
  };
  for (const [k, v] of Object.entries(optional)) if (v !== undefined) Object.assign(dto, { [k]: v });
  return dto;
}

/** ฟังก์ชันที่เขียน DB ตอนอัปโหลด แยกไว้ให้ test สั่งให้ล้มกลางทางเพื่อตรวจว่า transaction rollback ครบ */
export const uploadSteps = { insertDocument, insertDocumentFile, transitionDocumentStatus, insertProcessingJob, insertAudit };
export type UploadSteps = typeof uploadSteps;

/** ฟังก์ชันที่เขียน DB ตอนยกเลิก แยกไว้ให้ test สั่งให้ล้มกลางทาง (ต้อง rollback ทั้ง Documents, ProcessingQueue และ Audit) */
export const cancelSteps = { transitionDocumentStatus, cancelActiveJobs, insertAudit };
export type CancelSteps = typeof cancelSteps;

/** สถานะที่ผู้ใช้ role นี้ยกเลิกได้ (สิทธิ์ documents.cancel ตรวจที่ route แล้ว) */
export function cancellableStatuses(role: AuthContext['role']): readonly DocumentStatus[] {
  if (hasPermission(role, 'documents.cancelAny')) return ADMIN_CANCELLABLE_STATUSES;
  if (hasPermission(role, 'documents.cancel')) return SALES_CANCELLABLE_STATUSES;
  return [];
}

const STATUS_WORD: Partial<Record<DocumentStatus, string>> = { REJECTED: 'ถูก Reject แล้ว', CANCELLED: 'ถูกยกเลิกแล้ว' };

export interface OpenedFile {
  fileName: string;
  mimeType: string;
  length: number;
  read(offset: number, length: number): Promise<Buffer>;
}

const NOT_FOUND = 'ไม่พบเอกสาร หรือคุณไม่มีสิทธิ์ดูเอกสารนี้';
const sha256Hex = (buf: Buffer) => createHash('sha256').update(buf).digest();

export class DocumentService {
  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly steps: UploadSteps = uploadSteps,
    private readonly cancelling: CancelSteps = cancelSteps,
  ) {}

  async list(actor: AuthContext, query: DocumentListQuery): Promise<Paginated<PoDocumentDto>> {
    // ไม่ระบุสถานะ = ซ่อน CANCELLED, เลือก CANCELLED ในตัวกรองจึงเห็น
    const filter = { ...query, ownerId: documentScope(actor), excludeStatuses: HIDDEN_BY_DEFAULT_STATUSES };
    const { rows, total } = await this.db.run((q) => listDocuments(q, filter));
    return { items: rows.map(toDocumentDto), total, page: query.page, pageSize: query.pageSize };
  }

  async get(actor: AuthContext, documentNo: string): Promise<PoDocumentDto> {
    return toDocumentDto(await this.mustFind(actor, documentNo));
  }

  /**
   * หาไฟล์ซ้ำก่อนอัปโหลด: คืนเอกสารที่ยังมีผลก่อน ถ้าไม่มีจึงคืนเอกสาร REJECTED หรือ CANCELLED ล่าสุด
   * ถ้าเอกสารเป็นของคนอื่นที่ผู้เรียกไม่มีสิทธิ์เห็น ส่งเฉพาะ id และ status
   */
  async findByHash(actor: AuthContext, sha256: Buffer): Promise<PoDocumentDto | DuplicateHint | null> {
    const found = (await this.db.run((q) => findDocumentsBySha256(q, sha256)))[0];
    if (!found) return null;
    const scope = documentScope(actor);
    if (scope !== null && found.UploadedByUserId !== scope) return { id: found.DocumentNo, status: found.Status };
    return toDocumentDto(found);
  }

  /**
   * บันทึกเอกสาร + ไฟล์ + งานในคิว ใน transaction เดียว สถานะหลัง commit = QUEUED ไม่เขียนไฟล์ลง disk
   * ไฟล์ซ้ำกับเอกสารที่ยังมีผล = 409, ซ้ำเฉพาะกับเอกสาร REJECTED หรือ CANCELLED = รับได้พร้อมคำเตือน
   */
  async upload(actor: AuthContext, file: IncomingFile | undefined, meta: RequestMeta): Promise<{ document: PoDocumentDto; warning?: string }> {
    const info = inspectUpload(file, await this.settings.uploadPolicy());
    const content = file!.buffer;
    const sha = sha256Hex(content);
    const audit = (q: Queryable, e: Pick<AuditEntry, 'result' | 'documentId' | 'remark'>) =>
      this.steps.insertAudit(q, { username: actor.username, action: 'UPLOAD', fieldName: info.fileName, newValue: info.fileName, requestId: meta.requestId, ipAddress: meta.ip, ...e });

    const existing = await this.db.run((q) => findDocumentsBySha256(q, sha));
    const active = existing.find((d) => !isReuploadable(d.Status));
    if (active) throw await this.duplicate(active, audit);
    const previous = existing[0];

    // จองเลขใน transaction สั้นแยกจากการบันทึกไฟล์ ไม่ให้การอัปโหลดพร้อมกันรอกัน (เลขข้ามได้ ตาม DB_SCHEMA ข้อ 9)
    const { documentNo, jobNo } = await this.db.transaction(async (q) => ({ documentNo: await nextDocumentNo(q), jobNo: await nextJobNo(q) }));
    const warning = previous
      ? `ไฟล์นี้เคยอัปโหลดเป็น ${previous.DocumentNo} ซึ่ง${STATUS_WORD[previous.Status] ?? previous.Status} ระบบรับไฟล์ใหม่เป็น ${documentNo}`
      : undefined;

    try {
      const row = await this.db.transaction(async (q) => {
        const id = await this.steps.insertDocument(q, { documentNo, ...info, fileSize: info.size, sha256: sha, uploadedByUserId: actor.userId });
        await this.steps.insertDocumentFile(q, id, content);
        await this.steps.transitionDocumentStatus(q, id, 'NEW', 'QUEUED');
        await this.steps.insertProcessingJob(q, { jobNo, documentId: id, jobType: 'DOCUMENT_QUEUE' });
        await audit(q, { result: warning ? 'WARNING' : 'SUCCESS', documentId: id, remark: warning ?? `${info.fileType} ${info.size} bytes` });
        return findDocumentById(q, id);
      });
      if (!row) throw new Error('อ่านเอกสารที่เพิ่งบันทึกไม่ได้');
      return { document: toDocumentDto(row), ...(warning ? { warning } : {}) };
    } catch (err) {
      // อัปโหลดไฟล์เดียวกันพร้อมกัน: unique index UQ_Documents_Sha256 กันไว้ คนที่สองได้ 409
      if (isUniqueViolation(err) && String((err as Error).message).includes('UQ_Documents_Sha256')) {
        const winner = (await this.db.run((q) => findDocumentsBySha256(q, sha))).find((d) => !isReuploadable(d.Status));
        if (winner) throw await this.duplicate(winner, audit);
      }
      throw err;
    }
  }

  /**
   * เปิดไฟล์ต้นฉบับ: ตรวจสิทธิ์เห็นเอกสารแบบเดียวกับ GET /documents/:id และบันทึก Audit ก่อนส่งไฟล์
   * อ่านไฟล์ทีละช่วงผ่าน read() ไม่โหลดทั้งไฟล์
   */
  async openFile(actor: AuthContext, documentNo: string, download: boolean, meta: RequestMeta): Promise<OpenedFile> {
    const doc = await this.mustFind(actor, documentNo);
    const length = await this.db.run((q) => fileLength(q, doc.DocumentId));
    // เนื้อไฟล์บันทึกใน transaction เดียวกับเอกสารเสมอ ถ้าไม่มีแปลว่าถูกลบออกภายหลัง (เช่นล้างข้อมูลทดสอบ) ตอบ 410 ไม่ใช่ 500
    if (length === undefined) throw new AppError(410, 'FILE_DELETED', 'ไฟล์ถูกลบออกจากระบบแล้ว');
    await this.db.run((q) =>
      insertAudit(q, {
        username: actor.username,
        action: 'DOWNLOAD',
        result: 'SUCCESS',
        documentId: doc.DocumentId,
        fieldName: doc.FileName,
        remark: download ? 'ดาวน์โหลดไฟล์' : 'เปิดดูไฟล์',
        requestId: meta.requestId,
        ipAddress: meta.ip,
      }),
    );
    return {
      fileName: doc.FileName,
      mimeType: doc.MimeType,
      length,
      read: (offset, len) => this.db.run((q) => readFileChunk(q, doc.DocumentId, offset, len)),
    };
  }

  /**
   * Retry จากหน้า Documents (STATE_MACHINE ข้อ 3 #15, #33 และปุ่ม Retry ขณะ RETRY_WAIT)
   * - RETRY_WAIT: ให้งานที่รออยู่ทำทันที ไม่เปลี่ยนสถานะ
   * - NEED_MAPPING → QUEUED: งานใหม่เริ่มที่ขั้น mapping
   * - ERROR → QUEUED: งานล่าสุดต้อง FAILED และยังไม่ครบ retry.maxRetryCount ใช้แถวงานเดิม
   * ERROR ที่มาจากการส่ง SAP (#34) ยังไม่มีใน BE-4 เพราะยังไม่มี PostingQueue จะเพิ่มใน BE-10
   */
  async retry(actor: AuthContext, documentNo: string, meta: RequestMeta): Promise<PoDocumentDto> {
    const maxRetry = await this.settings.maxRetryCount();
    const row = await this.db.transaction(async (q) => {
      const doc = await lockDocumentByNo(q, documentNo, documentScope(actor));
      if (!doc) throw AppError.notFound(NOT_FOUND, 'DOCUMENT_NOT_FOUND');
      if (doc.Status === 'POSTING_UNKNOWN') {
        throw AppError.conflict('POSTING_UNKNOWN ห้าม Retry โดยตรง ต้องตรวจสอบผลการสร้าง SO ใน SAP ก่อน', 'POSTING_UNKNOWN');
      }
      if (!RETRYABLE_STATUSES.includes(doc.Status)) {
        throw AppError.conflict(`Retry ได้เฉพาะสถานะ ${RETRYABLE_STATUSES.join(', ')} (ปัจจุบัน ${doc.Status})`, 'RETRY_NOT_ALLOWED');
      }

      let remark: string;
      if (doc.Status === 'RETRY_WAIT') {
        if (!(await runWaitingJobNow(q, doc.DocumentId))) throw AppError.conflict('ไม่พบงานที่รอ Retry ของเอกสารนี้', 'NO_WAITING_JOB');
        remark = 'ให้งานที่รอ Retry ทำทันที';
      } else if (doc.Status === 'NEED_MAPPING') {
        await transitionDocumentStatus(q, doc.DocumentId, 'NEED_MAPPING', 'QUEUED', { clearError: true });
        const jobNo = await nextJobNo(q);
        await insertProcessingJob(q, { jobNo, documentId: doc.DocumentId, jobType: 'MASTER_DATA_MAPPING' });
        remark = `จับคู่ข้อมูลใหม่ (${jobNo})`;
      } else {
        const job = await latestJobOfDocument(q, doc.DocumentId);
        if (job?.Status !== 'FAILED') throw AppError.conflict('ไม่มีงานที่ล้มเหลวให้ Retry', 'NO_FAILED_JOB');
        if (job.Attempts >= maxRetry) {
          throw AppError.conflict(
            `Retry ครบจำนวนสูงสุดแล้ว (${job.Attempts}/${maxRetry}) Admin เพิ่มจำนวนได้ที่ Settings → Retry Policy`,
            'RETRY_LIMIT_REACHED',
          );
        }
        await transitionDocumentStatus(q, doc.DocumentId, 'ERROR', 'QUEUED', { clearError: true });
        if (!(await requeueFailedJob(q, job.JobId))) throw AppError.conflict('สถานะงานเปลี่ยนไปแล้ว กรุณารีเฟรช', 'STATUS_CHANGED');
        remark = job.JobNo;
      }
      await insertAudit(q, {
        username: actor.username,
        action: 'RETRY',
        result: 'SUCCESS',
        documentId: doc.DocumentId,
        oldValue: doc.Status,
        remark,
        requestId: meta.requestId,
        ipAddress: meta.ip,
      });
      return findDocumentById(q, doc.DocumentId);
    });
    if (!row) throw AppError.notFound(NOT_FOUND, 'DOCUMENT_NOT_FOUND');
    return toDocumentDto(row);
  }

  /**
   * ยกเลิกเอกสาร (STATE_MACHINE ข้อ 3 #37) ไม่ลบแถว Documents หรือ DocumentFiles
   * Documents → CANCELLED, งานค้างใน ProcessingQueue → CANCELLED และ Audit CANCEL อยู่ใน transaction เดียว
   * - Sales: เฉพาะเอกสารของตัวเอง (ของคนอื่น = 404) ที่ QUEUED
   * - Admin: ทุกเอกสารใน ADMIN_CANCELLABLE_STATUSES ที่ยังไม่เคยอนุมัติ (ApprovedAt IS NULL)
   * - Reviewer, Approver: 403 ที่ route (documents.cancel)
   */
  async cancel(actor: AuthContext, documentNo: string, reason: string, meta: RequestMeta): Promise<PoDocumentDto> {
    const allowed = cancellableStatuses(actor.role);
    if (allowed.length === 0) throw AppError.forbidden();
    const row = await this.db.transaction(async (q) => {
      const doc = await lockDocumentByNo(q, documentNo, documentScope(actor));
      if (!doc) throw AppError.notFound(NOT_FOUND, 'DOCUMENT_NOT_FOUND');
      if (doc.Status === 'CANCELLED') throw AppError.conflict(`${doc.DocumentNo} ถูกยกเลิกไปแล้ว`, 'ALREADY_CANCELLED');
      if (!allowed.includes(doc.Status)) {
        throw AppError.conflict(
          allowed.length === 1
            ? `ยกเลิกได้เฉพาะเอกสารที่ยังรอคิว (${allowed[0]}) ปัจจุบัน ${doc.Status}`
            : `เอกสารสถานะ ${doc.Status} ยกเลิกไม่ได้ (อนุมัติแล้ว ส่ง SAP แล้ว หรือเป็นสถานะสุดท้าย)`,
          'CANCEL_NOT_ALLOWED',
        );
      }
      // ERROR/RETRY_WAIT ของงานส่ง SAP (BE-10) และเอกสารที่เคยอนุมัติแล้ว ห้ามยกเลิก
      if (doc.ApprovedAt) throw AppError.conflict('เอกสารนี้อนุมัติแล้ว ยกเลิกไม่ได้', 'CANCEL_NOT_ALLOWED');

      await this.cancelling.transitionDocumentStatus(q, doc.DocumentId, doc.Status, 'CANCELLED', { cancel: { reason, by: actor.username } });
      const jobs = await this.cancelling.cancelActiveJobs(q, doc.DocumentId, `ยกเลิกเอกสารโดย ${actor.username}: ${reason}`);
      await this.cancelling.insertAudit(q, {
        username: actor.username,
        action: 'CANCEL',
        result: 'SUCCESS',
        documentId: doc.DocumentId,
        fieldName: 'Status',
        oldValue: doc.Status,
        newValue: 'CANCELLED',
        remark: `เหตุผล: ${reason}${jobs ? ` (ยกเลิกงานในคิว ${jobs} งาน)` : ''}`,
        requestId: meta.requestId,
        ipAddress: meta.ip,
      });
      return findDocumentById(q, doc.DocumentId);
    });
    if (!row) throw AppError.notFound(NOT_FOUND, 'DOCUMENT_NOT_FOUND');
    return toDocumentDto(row);
  }

  /** ไม่มีเอกสาร หรือ Sales ขอเอกสารของคนอื่น = 404 เหมือนกัน (ไม่บอกว่ามีอยู่) */
  private async mustFind(actor: AuthContext, documentNo: string): Promise<DocumentRow> {
    const doc = await this.db.run((q) => findDocumentByNo(q, documentNo, documentScope(actor)));
    if (!doc) throw AppError.notFound(NOT_FOUND, 'DOCUMENT_NOT_FOUND');
    return doc;
  }

  /** บันทึก Audit ไฟล์ซ้ำ (นอก transaction ที่ rollback ไปแล้ว) และคืน error 409 */
  private async duplicate(
    existing: DocumentRow,
    audit: (q: Queryable, e: Pick<AuditEntry, 'result' | 'documentId' | 'remark'>) => Promise<void>,
  ): Promise<AppError> {
    await this.db.run((q) => audit(q, { result: 'FAILED', documentId: existing.DocumentId, remark: `ไฟล์ซ้ำกับ ${existing.DocumentNo} (${existing.Status})` }));
    return AppError.conflict(`ไฟล์นี้มีอยู่ในระบบแล้ว (${existing.DocumentNo} · ${existing.Status})`, 'DUPLICATE_FILE');
  }
}
