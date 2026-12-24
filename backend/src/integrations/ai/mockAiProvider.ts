import { setTimeout as sleep } from 'node:timers/promises';
import { EXTRACTION_SCHEMA_VERSION, type PoExtraction } from '../../domain/extraction.js';
import { PermanentAiError, TransientAiError, type AiExtractionInput, type AiExtractionOutput, type AiExtractionProvider } from './aiProvider.js';

/**
 * Mock AI (ใช้จนกว่าจะมี Claude API ใน BE-6) ไม่ส่งข้อมูลออกนอกเครื่อง
 * - PDF ที่มีข้อความ: ดึงค่าที่หาเจอด้วย regex ง่าย ๆ ค่าที่หาไม่เจอเป็น null และอยู่ใน uncertainFields
 * - ไม่มีข้อความ (scanned / รูปภาพ): ไม่มีอะไรให้อ่าน จึงใส่ค่าตัวอย่างที่มีคำว่า MOCK ทุกค่า ตัวเลขเป็น null
 * ผลทุกรายการบันทึก Provider = MOCK ใน DocumentExtractions เพื่อหาไปอ่านใหม่ตอน BE-6
 *
 * ชื่อไฟล์ที่มีคำเหล่านี้ใช้ลองบนเว็บ (เฉพาะ AI_PROVIDER=mock):
 *   mock-invalid = ผลไม่ผ่าน schema (เอกสารเป็น NEED_REVIEW)
 *   mock-error   = error ชั่วคราวทุกครั้ง (RETRY_WAIT แล้วจบที่ ERROR เมื่อครบจำนวน)
 *   mock-fatal   = error ถาวร (ERROR ทันที)
 */
export const MOCK_MODEL = 'mock-regex-v1';
export const MOCK_PROMPT_VERSION = 'mock-1';
export const MOCK_MARK = 'MOCK';

const money = (v: string | undefined) => {
  if (v === undefined) return null;
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

const firstMatch = (text: string, re: RegExp) => re.exec(text)?.[1]?.trim() || null;

/** ค่าจากข้อความ PDF (ไม่แต่งค่า) */
export function extractFromText(text: string): PoExtraction {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nameLine = lines.find((l) => /(CO\.,?\s*LTD|COMPANY|LIMITED|บริษัท|ห้างหุ้นส่วน)/i.test(l)) ?? null;

  const header: PoExtraction['header'] = {
    customerName: nameLine ? nameLine.slice(0, 200) : null,
    customerTaxId: firstMatch(text, /(?:Tax\s*ID|เลขประจำตัวผู้เสียภาษี)\D{0,20}(\d{13})/i),
    customerPo: firstMatch(text, /(?:PO\s*(?:Number|No\.?)|เลขที่ใบสั่งซื้อ)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9\-/]{1,99})/i),
    documentDate: null,
    deliveryDate: null,
    currency: firstMatch(text, /Currency\s*:?\s*([A-Z]{3})\b/),
    paymentTerms: firstMatch(text, /Payment\s*(?:Terms?)?\s*:?\s*([^\n]{1,100})/i),
    shippingAddress: firstMatch(text, /Ship\s*to\s*:?\s*([^\n]{1,500})/i),
  };

  const items: PoExtraction['lines'] = [];
  const row = /^(\d{1,4})\s+(\S+)\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s+([A-Za-z]{1,20})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})$/;
  for (const l of lines) {
    const m = row.exec(l);
    if (!m) continue;
    items.push({
      lineNo: items.length + 1,
      customerItemCode: m[2]!.slice(0, 100),
      description: m[3]!.slice(0, 500),
      quantity: money(m[4]),
      uom: m[5]!.toUpperCase(),
      unitPrice: money(m[6]),
      grossPrice: null,
      discount: null,
      vat: null,
      lineTotal: money(m[7]),
    });
  }

  const summary: PoExtraction['summary'] = {
    subtotal: money(/Sub\s*Total\s*([\d,]+\.\d{2})/i.exec(text)?.[1]),
    discountAmount: null,
    vatAmount: money(/VAT(?:\s*\d+(?:\.\d+)?\s*%)?\s+([\d,]+\.\d{2})/i.exec(text)?.[1]),
    grandTotal: money(/Grand\s*Total\s*([\d,]+\.\d{2})/i.exec(text)?.[1]),
  };

  const uncertainFields = [
    ...Object.entries(header).filter(([, v]) => v === null).map(([k]) => `header.${k}`),
    ...Object.entries(summary).filter(([, v]) => v === null).map(([k]) => `summary.${k}`),
    ...(items.length === 0 ? ['lines'] : []),
  ];
  const found = Object.values(header).filter((v) => v !== null).length + items.length;
  // Mock ไม่ใช่ AI จริง ความมั่นใจจึงไม่เกิน 60
  const confidence = found === 0 ? 0 : Math.min(60, 20 + found * 5);
  return { header, lines: items, summary, confidence, uncertainFields };
}

/** ไม่มีข้อความให้อ่าน: ทุกค่าที่เป็นข้อความมีคำว่า MOCK ตัวเลขทุกตัวเป็น null */
export function placeholderExtraction(documentNo: string): PoExtraction {
  return {
    header: {
      customerName: `${MOCK_MARK} CUSTOMER (ไม่ได้อ่านจากเอกสาร)`,
      customerTaxId: null,
      customerPo: `${MOCK_MARK}-PO-${documentNo}`,
      documentDate: null,
      deliveryDate: null,
      currency: null,
      paymentTerms: null,
      shippingAddress: null,
    },
    lines: [
      {
        lineNo: 1, customerItemCode: `${MOCK_MARK}-ITEM-1`, description: `${MOCK_MARK} ITEM (ไม่ได้อ่านจากเอกสาร)`,
        quantity: null, uom: null, unitPrice: null, grossPrice: null, discount: null, vat: null, lineTotal: null,
      },
    ],
    summary: { subtotal: null, discountAmount: null, vatAmount: null, grandTotal: null },
    confidence: 0,
    uncertainFields: ['header.customerName', 'header.customerPo', 'lines[0].customerItemCode', 'lines[0].description'],
  };
}

export class MockAiProvider implements AiExtractionProvider {
  readonly name = 'MOCK' as const;

  /** delayMs ใช้จำลองเวลาที่ AI ใช้ (test งานพร้อมกันและ timeout) */
  constructor(private readonly delayMs = 0) {}

  async extract(input: AiExtractionInput): Promise<AiExtractionOutput> {
    // timers/promises ให้ AbortError เสมอ จึงโยนเหตุผลที่ผู้เรียกส่งมาแทน (เช่น JobTimeoutError)
    if (this.delayMs > 0) await sleep(this.delayMs, undefined, { signal: input.signal }).catch(() => input.signal.throwIfAborted());
    input.signal.throwIfAborted();
    const name = input.fileName.toLowerCase();
    if (name.includes('mock-error')) throw new TransientAiError(`${MOCK_MARK}: จำลอง error ชั่วคราวจาก AI (ชื่อไฟล์มี mock-error)`);
    if (name.includes('mock-fatal')) throw new PermanentAiError(`${MOCK_MARK}: จำลอง error ถาวรจาก AI (ชื่อไฟล์มี mock-fatal)`);

    const base = { provider: this.name, model: MOCK_MODEL, promptVersion: `${MOCK_PROMPT_VERSION}/s${EXTRACTION_SCHEMA_VERSION}` };
    if (name.includes('mock-invalid')) {
      // รูปแบบผิดโดยตั้งใจ: ไม่มี lines, confidence เป็นข้อความ
      return { ...base, rawResponse: JSON.stringify({ header: { customerName: `${MOCK_MARK} INVALID` }, confidence: 'high', note: `${MOCK_MARK}: ผลไม่ผ่าน schema โดยตั้งใจ` }) };
    }
    const data = input.text ? extractFromText(input.text) : placeholderExtraction(input.documentNo);
    return { ...base, rawResponse: JSON.stringify(data) };
  }
}
