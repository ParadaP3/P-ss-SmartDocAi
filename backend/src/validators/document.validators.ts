import { z } from 'zod';
import { DOCUMENT_STATUSES } from '../domain/documentStatus.js';
import { DOCUMENT_SORT_FIELDS, type DocumentSortField } from '../repositories/document.repository.js';

/** รหัสเอกสารใน path เช่น DOC-2026-0001 */
export const documentIdParams = z.object({ id: z.string().regex(/^DOC-\d{4}-\d{1,10}$/, 'รหัสเอกสารไม่ถูกต้อง') });

/** sha256 hex 64 ตัว คืนเป็น Buffer 32 byte */
export const byHashQuery = z.object({
  sha256: z
    .string({ error: 'กรุณาระบุ sha256' })
    .trim()
    .regex(/^[0-9a-fA-F]{64}$/, 'sha256 ต้องเป็นเลขฐาน 16 ยาว 64 ตัว')
    .transform((v) => Buffer.from(v, 'hex')),
});

export const fileQuery = z.object({
  download: z
    .enum(['1', '0', 'true', 'false'], { error: 'download ต้องเป็น 1 หรือ 0' })
    .optional()
    .transform((v) => v === '1' || v === 'true'),
});

const BANGKOK_OFFSET = '+07:00';
const DAY_MS = 86_400_000;

const dateOnly = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} ต้องอยู่ในรูปแบบ YYYY-MM-DD`)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
    }, `${label} ไม่ใช่วันที่ที่มีอยู่จริง`);

/** วันที่ YYYY-MM-DD ตามเวลา Asia/Bangkok → เวลาเริ่มวันเป็น UTC (API_CONTRACT.md ข้อ 1) */
export const bangkokDayStartUtc = (day: string) => new Date(`${day}T00:00:00${BANGKOK_OFFSET}`);

/** รับค่าเดียว, array (status[]=A&status[]=B) หรือคั่นด้วย comma */
const statusList = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(z.enum(DOCUMENT_STATUSES, { error: 'สถานะเอกสารไม่ถูกต้อง' })).max(DOCUMENT_STATUSES.length))
  .transform((v) => [...new Set(v)]);

/**
 * DocumentQuery ใน frontend/src/types/api.ts
 * หน้าเว็บยังไม่ส่ง page จึงใช้ค่าเริ่มต้น pageSize = 1000 สูงสุด 5000 (API_CONTRACT.md ข้อ 5 #6)
 */
export const documentListQuery = z
  .object({
    status: statusList.optional(),
    customerId: z.string().trim().max(15, 'customerId ยาวเกินไป').optional(),
    from: dateOnly('from').optional(),
    to: dateOnly('to').optional(),
    search: z.string().trim().max(100, 'คำค้นหาต้องไม่เกิน 100 ตัวอักษร').optional(),
    page: z.coerce.number({ error: 'page ต้องเป็นตัวเลข' }).int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number({ error: 'pageSize ต้องเป็นตัวเลข' }).int().min(1).max(5000, 'pageSize สูงสุด 5000').default(1000),
    sortField: z
      .enum(Object.keys(DOCUMENT_SORT_FIELDS) as [DocumentSortField, ...DocumentSortField[]], { error: 'sortField ไม่ถูกต้อง' })
      .default('uploadedAt'),
    sortOrder: z.enum(['asc', 'desc'], { error: 'sortOrder ต้องเป็น asc หรือ desc' }).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'วันที่เริ่มต้องไม่หลังวันที่สิ้นสุด', path: ['from'] })
  .transform(({ from, to, customerId, search, status, ...rest }) => ({
    ...rest,
    ...(status?.length ? { statuses: status } : {}),
    ...(customerId ? { customerId } : {}),
    ...(search ? { search } : {}),
    ...(from ? { fromUtc: bangkokDayStartUtc(from) } : {}),
    ...(to ? { toUtc: new Date(bangkokDayStartUtc(to).getTime() + DAY_MS) } : {}),
  }));

/** POST /documents/:id/cancel ต้องมีเหตุผล (เก็บใน Documents.CancelReason nvarchar(500) และ AuditLogs) */
export const cancelBody = z.object(
  {
    reason: z
      .string({ error: 'กรุณาระบุเหตุผลที่ยกเลิก' })
      .trim()
      .min(1, 'กรุณาระบุเหตุผลที่ยกเลิก')
      .max(500, 'เหตุผลต้องไม่เกิน 500 ตัวอักษร'),
  },
  { error: 'กรุณาระบุเหตุผลที่ยกเลิก' },
);
