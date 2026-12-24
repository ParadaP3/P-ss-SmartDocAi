import type { Db } from '../config/db.js';
import { RETRYABLE_STATUSES, type DocumentStatus } from '../domain/documentStatus.js';
import { hasPermission } from '../domain/permissions.js';
import { findDocumentByNo, type JobType } from '../repositories/document.repository.js';
import { listJobLogs, listMonitorJobs, type MonitorJobRow } from '../repositories/processing.repository.js';
import type { AuthContext } from '../types/express.js';
import { AppError } from '../utils/errors.js';
import type { RequestMeta } from './auth.service.js';
import { documentScope, type DocumentService } from './document.service.js';
import type { SettingsService } from './settings.service.js';

/** ProcessingJobRow ใน frontend/src/types/processing.ts */
export interface ProcessingJobRowDto {
  id: string;
  documentId: string;
  jobType: JobType | 'SAP_POSTING';
  /** CANCELLED ไม่มีใน Frontend ส่งเป็น FAILED พร้อมเหตุผลใน errorMessage (DB_SCHEMA ข้อ 7) */
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'RETRY_WAIT' | 'POSTING_UNKNOWN';
  retryCount: number;
  maxRetry: number;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
  logs: { at: string; level: 'INFO' | 'WARN' | 'ERROR'; message: string }[];
  documentStatus: DocumentStatus;
  retryBlockedReason?: string;
}

/** จำนวนงานสูงสุดที่ส่งให้หน้า Monitor (API_CONTRACT ข้อ 5 #14) */
export const MONITOR_LIMIT = 1000;

/** เหตุผลที่ Retry ไม่ได้ ตรงกับ frontend/src/mocks/workflow.ts retryBlockedReason (ไม่มีค่า = Retry ได้) */
export function retryBlockedReason(row: Pick<MonitorJobRow, 'Status' | 'IsLatest' | 'DocumentStatus' | 'Attempts'>, maxRetry: number): string | undefined {
  if (row.Status === 'CANCELLED' || row.DocumentStatus === 'CANCELLED') return 'เอกสารถูกยกเลิกแล้ว Retry ไม่ได้';
  if (row.Status !== 'FAILED') return 'Retry ได้เฉพาะงานที่ล้มเหลว';
  if (!row.IsLatest) return 'มีงานใหม่กว่าของเอกสารนี้แล้ว';
  if (!RETRYABLE_STATUSES.includes(row.DocumentStatus)) return `เอกสารอยู่สถานะ ${row.DocumentStatus} แล้ว ไม่ต้อง Retry`;
  if (row.Attempts >= maxRetry) return `Retry ครบจำนวนสูงสุดแล้ว (${row.Attempts}/${maxRetry}) Admin เพิ่มจำนวนได้ที่ Settings → Retry Policy`;
  return undefined;
}

export interface JobListQuery {
  documentId?: string | undefined;
  jobType?: JobType | 'SAP_POSTING' | undefined;
}

export class ProcessingService {
  constructor(
    private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly documents: DocumentService,
  ) {}

  /**
   * GET /processing/jobs
   * - ไม่ระบุ documentId (หน้า Processing Monitor): เฉพาะ processing.view (Admin)
   * - ระบุ documentId (SO History): ทุก role ที่เห็นเอกสารนั้น Sales เอกสารคนอื่น = 404
   * - jobType=SAP_POSTING: ยังไม่มี PostingQueue จนถึง BE-10 คืน []
   */
  async listJobs(actor: AuthContext, query: JobListQuery): Promise<ProcessingJobRowDto[]> {
    let documentId: string | undefined;
    if (query.documentId) {
      const doc = await this.db.run((q) => findDocumentByNo(q, query.documentId!, documentScope(actor)));
      if (!doc) throw AppError.notFound('ไม่พบเอกสาร หรือคุณไม่มีสิทธิ์ดูเอกสารนี้', 'DOCUMENT_NOT_FOUND');
      documentId = doc.DocumentId;
    } else if (!hasPermission(actor.role, 'processing.view')) {
      throw AppError.forbidden();
    }
    if (query.jobType === 'SAP_POSTING') return [];

    const maxRetry = await this.settings.maxRetryCount();
    const rows = (await this.db.run((q) => listMonitorJobs(q, { limit: MONITOR_LIMIT, ...(documentId ? { documentId } : {}) }))).filter(
      (r) => !query.jobType || r.JobType === query.jobType,
    );
    const logs = await this.db.run((q) => listJobLogs(q, rows.map((r) => r.JobId)));
    const byJob = new Map<string, ProcessingJobRowDto['logs']>();
    for (const l of logs) {
      const list = byJob.get(l.JobId) ?? [];
      list.push({ at: l.LoggedAt.toISOString(), level: l.Level, message: l.Message });
      byJob.set(l.JobId, list);
    }
    return rows.map((r) => {
      const dto: ProcessingJobRowDto = {
        id: r.JobNo,
        documentId: r.DocumentNo,
        jobType: r.JobType,
        status: r.Status === 'CANCELLED' ? 'FAILED' : r.Status,
        retryCount: r.Attempts,
        maxRetry,
        logs: byJob.get(r.JobId) ?? [],
        documentStatus: r.DocumentStatus,
      };
      if (r.StartedAt) dto.startedAt = r.StartedAt.toISOString();
      if (r.CompletedAt) dto.completedAt = r.CompletedAt.toISOString();
      if (r.ErrorMessage) dto.errorMessage = r.ErrorMessage;
      const blocked = retryBlockedReason(r, maxRetry);
      if (blocked) dto.retryBlockedReason = blocked;
      return dto;
    });
  }

  /**
   * POST /processing/jobs/:id/retry (Admin) ใช้กฎเดียวกับปุ่ม Retry ในหน้า Documents (DocumentService.retry)
   * งานส่ง SAP (PST-xxxx) มีใน BE-10
   */
  async retry(actor: AuthContext, jobNo: string, meta: RequestMeta): Promise<void> {
    if (jobNo.startsWith('PST-')) throw AppError.notFound('งานส่ง SAP ยังไม่มีในระบบ (BE-10)', 'JOB_NOT_FOUND');
    const row = (await this.db.run((q) => listMonitorJobs(q, { limit: 1, jobNo })))[0];
    if (!row) throw AppError.notFound('ไม่พบงานนี้', 'JOB_NOT_FOUND');
    const blocked = retryBlockedReason(row, await this.settings.maxRetryCount());
    if (blocked) throw AppError.conflict(blocked, 'RETRY_NOT_ALLOWED');
    await this.documents.retry(actor, row.DocumentNo, meta);
  }
}
