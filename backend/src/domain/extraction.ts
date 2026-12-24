import { z } from 'zod';

/**
 * รูปแบบผลอ่านเอกสาร PO ตาม PROJECT_CONTEXT ข้อ 4 Business Phase 03
 * ใช้ร่วมกันทุก provider (MockAiProvider ใน BE-5 และ ClaudeAiProvider ใน BE-6)
 * ค่าที่อ่านไม่ได้หรือไม่ชัดต้องเป็น null ห้ามเดา และระบุ path ของ field นั้นใน uncertainFields
 * เปลี่ยนรูปแบบเมื่อไร ต้องเพิ่ม EXTRACTION_SCHEMA_VERSION (บันทึกใน DocumentExtractions.SchemaVersion)
 */
export const EXTRACTION_SCHEMA_VERSION = '1';

export const SOURCE_KINDS = ['DIGITAL', 'SCANNED', 'IMAGE'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

const text = (max: number) => z.string().trim().min(1).max(max).nullable();
/** จำนวนเงินและจำนวนเป็น number ใน JSON (BE-8 แปลงเป็น decimal.js ก่อนคำนวณ) */
const amount = z.number().finite().nullable();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'ต้องเป็น YYYY-MM-DD')
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'ไม่ใช่วันที่ที่มีอยู่จริง')
  .nullable();

export const extractionHeaderSchema = z.strictObject({
  customerName: text(200),
  customerTaxId: z.string().trim().regex(/^\d{13}$/, 'Tax ID ต้องเป็นตัวเลข 13 หลัก').nullable(),
  customerPo: text(100),
  documentDate: isoDate,
  deliveryDate: isoDate,
  currency: z.string().regex(/^[A-Z]{3}$/, 'ต้องเป็นรหัสสกุลเงิน 3 ตัว เช่น THB').nullable(),
  paymentTerms: text(100),
  shippingAddress: text(500),
});

export const extractionLineSchema = z.strictObject({
  lineNo: z.number().int().min(1),
  customerItemCode: text(100),
  description: text(500),
  quantity: amount,
  uom: text(20),
  unitPrice: amount,
  grossPrice: amount,
  discount: amount,
  vat: amount,
  lineTotal: amount,
});

export const extractionSummarySchema = z.strictObject({
  subtotal: amount,
  discountAmount: amount,
  vatAmount: amount,
  grandTotal: amount,
});

export const poExtractionSchema = z.strictObject({
  header: extractionHeaderSchema,
  lines: z.array(extractionLineSchema).max(500),
  summary: extractionSummarySchema,
  /** ความมั่นใจรวม 0–100 */
  confidence: z.number().min(0).max(100),
  /** path ของ field ที่ไม่มั่นใจ เช่น header.customerPo, lines[0].quantity */
  uncertainFields: z.array(z.string().min(1).max(100)).max(1000),
});

export type PoExtraction = z.infer<typeof poExtractionSchema>;

export type ParsedExtraction =
  | { valid: true; data: PoExtraction }
  | { valid: false; error: string };

/** ตรวจผลดิบ (ข้อความ JSON) จาก provider ผลไม่ใช่ JSON หรือไม่ผ่าน schema = valid false พร้อมเหตุผลสั้น ๆ */
export function parseExtraction(raw: string): ParsedExtraction {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { valid: false, error: 'ผลจาก AI ไม่ใช่ JSON' };
  }
  const r = poExtractionSchema.safeParse(json);
  if (r.success) return { valid: true, data: r.data };
  const issues = r.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
  return { valid: false, error: `ผลจาก AI ไม่ตรงรูปแบบ: ${issues.join('; ')}`.slice(0, 1000) };
}
