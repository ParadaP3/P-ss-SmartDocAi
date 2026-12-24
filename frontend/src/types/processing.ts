import type { DocumentStatus } from './document';

export type JobType = 'DOCUMENT_QUEUE' | 'AI_EXTRACTION' | 'MASTER_DATA_MAPPING' | 'VALIDATION' | 'SAP_POSTING';

/** CANCELLED = งานของเอกสารที่ถูกยกเลิก ไม่นับเป็นงานล้มเหลวหรืองานที่รออยู่ */
export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'RETRY_WAIT' | 'POSTING_UNKNOWN' | 'CANCELLED';

export interface ProcessingLog {
  at: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface ProcessingJob {
  id: string;
  documentId: string;
  jobType: JobType;
  status: JobStatus;
  retryCount: number;
  maxRetry: number;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
  logs: ProcessingLog[];
  /** (Mock) เวลาที่ตัวจำลอง workflow จะทำขั้นถัดไป — ไม่มีค่า = งานหยุดนิ่ง */
  nextAt?: string;
}

/** ผลการส่ง SAP ที่ให้ตัวจำลองสร้าง */
export type PostingOutcome = 'COMPLETED' | 'ERROR' | 'POSTING_UNKNOWN';

export interface ProcessingJobRow extends ProcessingJob {
  documentStatus?: DocumentStatus;
  /** เหตุผลที่ Retry ไม่ได้ (ไม่มีค่า = Retry ได้) */
  retryBlockedReason?: string;
}
