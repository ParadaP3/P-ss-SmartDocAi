import { describe, expect, it } from 'vitest';
import { canTransition } from '../../src/domain/documentStatus.js';
import { parseExtraction, poExtractionSchema } from '../../src/domain/extraction.js';
import { TransientAiError } from '../../src/integrations/ai/aiProvider.js';
import { extractFromText, MOCK_MARK, MockAiProvider, placeholderExtraction } from '../../src/integrations/ai/mockAiProvider.js';
import { classifySource, extractText } from '../../src/integrations/pdf/pdfText.js';
import { retryBlockedReason } from '../../src/services/processing.service.js';
import { backoffSeconds, JobTimeoutError, MAX_BACKOFF_SECONDS, userMessage } from '../../src/workers/processingWorker.js';
import { PDF, PNG } from '../fixtures/files.js';
import { textPdf } from '../fixtures/pdf.js';

const SAMPLE_TEXT = `SAMPLE INDUSTRIAL CO., LTD.
Tax ID 0105500000011 | SAMPLE ADDRESS, NOT A REAL COMPANY
PURCHASE ORDER
PO Number PO-10001-2601
Payment Credit 30 days
Currency THB
Ship to: Customer main warehouse (sample)
No. Item Code Description Qty Unit Unit Price Amount
1 01-FG1001 Stainless screw M6 x 20 mm 20 BOX 350.00 7,000.00
2 01-FG1002 Hex nut M6 20 BOX 180.00 3,600.00
Sub Total 10,600.00
VAT 7% 742.00
Grand Total 11,342.00`;

const input = (over: Partial<Parameters<MockAiProvider['extract']>[0]> = {}) => ({
  documentNo: 'DOC-2026-0001', fileName: 'po.pdf', fileType: 'PDF' as const, mimeType: 'application/pdf',
  content: PDF, sourceKind: 'DIGITAL' as const, text: SAMPLE_TEXT, signal: new AbortController().signal, ...over,
});

describe('schema ผลอ่านเอกสาร (Zod ใช้ร่วมกับ BE-6)', () => {
  it('ผลจาก Mock ผ่าน schema ทั้งแบบมีข้อความและไม่มีข้อความ', () => {
    expect(poExtractionSchema.safeParse(extractFromText(SAMPLE_TEXT)).success).toBe(true);
    expect(poExtractionSchema.safeParse(placeholderExtraction('DOC-2026-0001')).success).toBe(true);
  });

  it('ไม่ใช่ JSON, ขาด field, field เกิน, วันที่ไม่มีจริง, Tax ID ผิด = ไม่ผ่าน', () => {
    expect(parseExtraction('not json')).toEqual({ valid: false, error: 'ผลจาก AI ไม่ใช่ JSON' });
    const good = extractFromText(SAMPLE_TEXT);
    const bad = [
      { ...good, lines: undefined },
      { ...good, extra: 1 },
      { ...good, header: { ...good.header, documentDate: '2026-02-30' } },
      { ...good, header: { ...good.header, customerTaxId: '123' } },
      { ...good, confidence: 101 },
    ];
    for (const b of bad) {
      const r = parseExtraction(JSON.stringify(b));
      expect(r.valid, JSON.stringify(b).slice(0, 80)).toBe(false);
      if (!r.valid) expect(r.error.length).toBeLessThanOrEqual(1000);
    }
    expect(parseExtraction(JSON.stringify(good)).valid).toBe(true);
  });
});

describe('MockAiProvider', () => {
  it('ดึงค่าจากข้อความ PDF ได้ ไม่แต่งค่า (ค่าที่หาไม่เจอเป็น null และอยู่ใน uncertainFields)', () => {
    const r = extractFromText(SAMPLE_TEXT);
    expect(r.header).toMatchObject({ customerName: 'SAMPLE INDUSTRIAL CO., LTD.', customerTaxId: '0105500000011', customerPo: 'PO-10001-2601', currency: 'THB' });
    expect(r.header.documentDate).toBeNull();
    expect(r.uncertainFields).toContain('header.documentDate');
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ customerItemCode: '01-FG1001', quantity: 20, uom: 'BOX', unitPrice: 350, lineTotal: 7000 });
    expect(r.summary).toMatchObject({ subtotal: 10600, vatAmount: 742, grandTotal: 11342 });
    expect(r.confidence).toBeLessThanOrEqual(60);
    expect(JSON.stringify(r)).not.toContain(MOCK_MARK);
  });

  it('ไม่มีข้อความ (scanned/รูป): ทุกค่าข้อความที่แต่งขึ้นมีคำว่า MOCK และตัวเลขเป็น null', async () => {
    const out = await new MockAiProvider().extract(input({ text: null, sourceKind: 'SCANNED' }));
    expect(out.provider).toBe('MOCK');
    const data = JSON.parse(out.rawResponse);
    const strings: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (typeof v === 'string' && !path.startsWith('uncertainFields')) strings.push(v);
      else if (typeof v === 'number' && path !== 'confidence' && !path.endsWith('lineNo')) throw new Error(`ตัวเลขที่แต่งขึ้น: ${path}`);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    };
    walk(data, '');
    expect(strings.length).toBeGreaterThan(0);
    for (const s of strings) expect(s).toContain(MOCK_MARK);
    expect(data.confidence).toBe(0);
  });

  it('ชื่อไฟล์ mock-invalid / mock-error / mock-fatal', async () => {
    const p = new MockAiProvider();
    expect(parseExtraction((await p.extract(input({ fileName: 'x-mock-invalid.pdf' }))).rawResponse).valid).toBe(false);
    await expect(p.extract(input({ fileName: 'MOCK-ERROR.pdf' }))).rejects.toBeInstanceOf(TransientAiError);
    await expect(p.extract(input({ fileName: 'a-mock-fatal.pdf' }))).rejects.toMatchObject({ name: 'PermanentAiError' });
  });

  it('หยุดเมื่อ signal ถูก abort', async () => {
    const ac = new AbortController();
    const pending = new MockAiProvider(5000).extract(input({ signal: ac.signal }));
    ac.abort(new JobTimeoutError('หมดเวลา'));
    await expect(pending).rejects.toBeInstanceOf(JobTimeoutError);
  });
});

describe('แยก Digital / Scanned / Image', () => {
  it('classifySource ตามจำนวนตัวอักษรไม่นับช่องว่าง', () => {
    expect(classifySource('PDF', 'a b c', 3)).toBe('DIGITAL');
    expect(classifySource('PDF', '  a b \n ', 3)).toBe('SCANNED');
    expect(classifySource('PDF', null, 3)).toBe('SCANNED');
    expect(classifySource('PNG', 'lots of text', 1)).toBe('IMAGE');
  });

  it('PDF ที่มีข้อความจริงอ่านด้วย pdf-parse ได้เป็น DIGITAL', async () => {
    const r = await extractText('PDF', textPdf(['PO Number PO-TEST-0001', 'Grand Total 1,070.00']), 10);
    expect(r.sourceKind).toBe('DIGITAL');
    expect(r.text).toContain('PO-TEST-0001');
    expect(r.pages).toBe(1);
  });

  it('PDF ที่ไม่มีข้อความ = SCANNED, ไฟล์เสียไม่ล้มแต่เป็น SCANNED พร้อมคำเตือน, รูป = IMAGE', async () => {
    expect((await extractText('PDF', textPdf([]), 10)).sourceKind).toBe('SCANNED');
    const broken = await extractText('PDF', PDF, 10);
    expect(broken).toMatchObject({ sourceKind: 'SCANNED', text: null });
    expect(broken.warning).toBeTruthy();
    expect(await extractText('PNG', PNG, 10)).toEqual({ sourceKind: 'IMAGE', text: null, pages: null });
  });
});

describe('Retry policy ของ worker', () => {
  it('exponential backoff และเพดาน 1 วัน', () => {
    expect([1, 2, 3, 4].map((n) => backoffSeconds(300, n))).toEqual([300, 600, 1200, 2400]);
    expect(backoffSeconds(300, 20)).toBe(MAX_BACKOFF_SECONDS);
  });

  it('ข้อความ error ที่ไม่รู้จักไม่ส่งรายละเอียดภายในให้ผู้ใช้', () => {
    const msg = userMessage(Object.assign(new Error('Login failed for user sa at 10.0.0.5'), { name: 'ConnectionError' }));
    expect(msg).toContain('ConnectionError');
    expect(msg).not.toContain('10.0.0.5');
  });

  it('retryBlockedReason ตรงกับกฎของ Frontend', () => {
    const base = { Status: 'FAILED' as const, IsLatest: true, DocumentStatus: 'ERROR' as const, Attempts: 1 };
    expect(retryBlockedReason(base, 3)).toBeUndefined();
    expect(retryBlockedReason({ ...base, Status: 'RUNNING' }, 3)).toBe('Retry ได้เฉพาะงานที่ล้มเหลว');
    expect(retryBlockedReason({ ...base, Status: 'CANCELLED' }, 3)).toContain('ยกเลิก');
    expect(retryBlockedReason({ ...base, IsLatest: false }, 3)).toContain('งานใหม่กว่า');
    expect(retryBlockedReason({ ...base, DocumentStatus: 'NEED_REVIEW' }, 3)).toContain('NEED_REVIEW');
    expect(retryBlockedReason({ ...base, Attempts: 3 }, 3)).toContain('3/3');
  });

  it('ขั้นที่ worker ใช้ต้องมีใน state machine และข้ามขั้นไม่ได้', () => {
    for (const [a, b] of [['QUEUED', 'PROCESSING'], ['RETRY_WAIT', 'PROCESSING'], ['PROCESSING', 'EXTRACTED'], ['EXTRACTED', 'NEED_MAPPING'], ['PROCESSING', 'NEED_REVIEW']] as const) {
      expect(canTransition(a, b), `${a}→${b}`).toBe(true);
    }
    for (const [a, b] of [['QUEUED', 'EXTRACTED'], ['QUEUED', 'NEED_MAPPING'], ['PROCESSING', 'NEED_MAPPING'], ['CANCELLED', 'PROCESSING'], ['CANCELLED', 'NEED_MAPPING']] as const) {
      expect(canTransition(a, b), `${a}→${b}`).toBe(false);
    }
  });
});
