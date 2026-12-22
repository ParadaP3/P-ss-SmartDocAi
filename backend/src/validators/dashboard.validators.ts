import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'วันที่ต้องเป็นรูปแบบ YYYY-MM-DD').refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'วันที่ไม่ถูกต้อง');

/** role ใน query ถูกละไว้ (ใช้ role จาก session เท่านั้น) */
export const dashboardQuery = z
  .object({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, 'วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด');
