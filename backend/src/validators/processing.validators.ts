import { z } from 'zod';

const JOB_TYPES = ['DOCUMENT_QUEUE', 'AI_EXTRACTION', 'MASTER_DATA_MAPPING', 'VALIDATION', 'SAP_POSTING'] as const;

/** GET /processing/jobs: ไม่ระบุ = ทุกงาน (Admin), documentId = งานของเอกสารนั้น */
export const jobListQuery = z.object({
  documentId: z.string().regex(/^DOC-\d{4}-\d{1,10}$/, 'รหัสเอกสารไม่ถูกต้อง').optional(),
  jobType: z.enum(JOB_TYPES, { error: 'jobType ไม่ถูกต้อง' }).optional(),
});

/** รหัสงาน JOB-0001 (ProcessingQueue) หรือ PST-0001 (PostingQueue, BE-10) */
export const jobIdParams = z.object({ id: z.string().regex(/^(JOB|PST)-\d{1,10}$/, 'รหัสงานไม่ถูกต้อง') });
