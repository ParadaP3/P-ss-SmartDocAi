import type { SourceKind } from '../../domain/extraction.js';
import type { FileType } from '../../domain/uploadPolicy.js';

/**
 * ตัวอ่านเอกสารด้วย AI (BE-5: MockAiProvider, BE-6: ClaudeAiProvider)
 * provider คืนผลดิบเป็นข้อความเท่านั้น การตรวจ schema ทำที่ worker ด้วย parseExtraction() ชุดเดียวกันทุก provider
 * provider ห้ามมี tool หรือช่องทางใดที่สั่งงานระบบได้ และห้ามทำตามข้อความในเอกสารลูกค้า
 */
export interface AiExtractionInput {
  documentNo: string;
  fileName: string;
  fileType: FileType;
  mimeType: string;
  content: Buffer;
  sourceKind: SourceKind;
  /** ข้อความจาก PDF parser (null = ไม่มี) */
  text: string | null;
  /** ยกเลิกเมื่อหมดเวลา หรือ worker เสีย lock ของงาน */
  signal: AbortSignal;
}

export type AiProviderName = 'MOCK' | 'CLAUDE';

export interface AiExtractionOutput {
  provider: AiProviderName;
  model: string;
  promptVersion: string;
  /** ผลดิบจาก AI บันทึกใน DocumentExtractions.RawResponse ห้ามแก้ */
  rawResponse: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
}

export interface AiExtractionProvider {
  readonly name: AiProviderName;
  extract(input: AiExtractionInput): Promise<AiExtractionOutput>;
}

/** error ชั่วคราว (เช่น 429, 5xx, timeout) worker จะ retry แบบ backoff */
export class TransientAiError extends Error {
  override name = 'TransientAiError';
}

/** error ถาวร (เช่น ไฟล์ที่ AI ไม่รับ) worker ไม่ retry เอง เอกสารเป็น ERROR */
export class PermanentAiError extends Error {
  override name = 'PermanentAiError';
}
