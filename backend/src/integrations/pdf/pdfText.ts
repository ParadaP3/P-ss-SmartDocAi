import { PDFParse } from 'pdf-parse';
import type { SourceKind } from '../../domain/extraction.js';
import type { FileType } from '../../domain/uploadPolicy.js';

export interface TextExtraction {
  sourceKind: SourceKind;
  /** ข้อความจาก PDF (ตัดช่องว่างหัวท้ายแล้ว) null = ไม่มี (รูปภาพ) หรืออ่านไม่ได้ */
  text: string | null;
  pages: number | null;
  /** อ่าน PDF ไม่ได้ (ไฟล์เสีย มีรหัสผ่าน) worker บันทึกเป็น WARN แล้วส่งให้ AI อ่านแบบ scanned */
  warning?: string;
}

/** จำนวนตัวอักษรที่ไม่ใช่ช่องว่าง */
export const meaningfulLength = (text: string) => text.replace(/\s+/g, '').length;

/**
 * แยก Digital / Scanned / Image
 * PDF ที่มีตัวอักษร (ไม่นับช่องว่าง) น้อยกว่า minChars ถือว่าเป็น scanned (ภาพสแกนไม่มี text layer)
 */
export function classifySource(fileType: FileType, text: string | null, minChars: number): SourceKind {
  if (fileType !== 'PDF') return 'IMAGE';
  return text !== null && meaningfulLength(text) >= minChars ? 'DIGITAL' : 'SCANNED';
}

/** อ่านข้อความจาก PDF ด้วย pdf-parse (ไม่เขียนไฟล์ลง disk) */
export async function readPdfText(content: Buffer): Promise<{ text: string; pages: number }> {
  // pdf-parse ใช้ Uint8Array และอาจย้าย buffer ไป worker thread จึงส่งสำเนา
  const parser = new PDFParse({ data: new Uint8Array(content) });
  try {
    const r = await parser.getText();
    // ตัดบรรทัดเลขหน้าที่ pdf-parse เติมเอง (-- 1 of 2 --)
    const text = r.text.replace(/^-- \d+ of \d+ --$/gm, '').trim();
    return { text, pages: r.total };
  } finally {
    await parser.destroy();
  }
}

export async function extractText(fileType: FileType, content: Buffer, minChars: number): Promise<TextExtraction> {
  if (fileType !== 'PDF') return { sourceKind: 'IMAGE', text: null, pages: null };
  try {
    const { text, pages } = await readPdfText(content);
    return { sourceKind: classifySource(fileType, text, minChars), text: text || null, pages };
  } catch (err) {
    return { sourceKind: 'SCANNED', text: null, pages: null, warning: `อ่านข้อความจาก PDF ไม่ได้ (${(err as Error).name}) ส่งให้ AI อ่านแบบภาพ` };
  }
}
