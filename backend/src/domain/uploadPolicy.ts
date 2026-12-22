import { AppError } from '../utils/errors.js';

/**
 * กติกาตรวจไฟล์อัปโหลด (PROJECT_CONTEXT ข้อ 4 Business Phase 01)
 * ตรวจ extension, MIME ที่ client ส่ง, file signature (magic bytes) และขนาด
 * ชนิดไฟล์จริงตัดสินจาก signature เท่านั้น ไม่เชื่อ MIME หรือ extension จาก client
 */

export type FileKind = 'PDF' | 'JPEG' | 'PNG';
export type FileType = 'PDF' | 'JPG' | 'JPEG' | 'PNG';

/** เพดานที่ DB รับ (CK_Documents_FileSize) ค่าใน Settings ตั้งต่ำกว่านี้ได้ แต่สูงกว่าไม่ได้ */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const SUPPORTED_FILE_TYPES: readonly FileType[] = ['PDF', 'JPG', 'JPEG', 'PNG'];

const KIND_OF_TYPE: Record<FileType, FileKind> = { PDF: 'PDF', JPG: 'JPEG', JPEG: 'JPEG', PNG: 'PNG' };

export const MIME_OF_KIND: Record<FileKind, string> = { PDF: 'application/pdf', JPEG: 'image/jpeg', PNG: 'image/png' };

/** MIME ที่ browser อาจส่งมาสำหรับไฟล์แต่ละชนิด (ว่างหรือ octet-stream = ไม่รู้ ยอมรับ) */
const CLIENT_MIMES: Record<FileKind, readonly string[]> = {
  PDF: ['application/pdf', 'application/x-pdf', 'application/acrobat'],
  JPEG: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  PNG: ['image/png', 'image/x-png'],
};
const UNKNOWN_MIMES = ['', 'application/octet-stream', 'binary/octet-stream'];

const startsWith = (buf: Buffer, sig: readonly number[]) => buf.length >= sig.length && sig.every((b, i) => buf[i] === b);

/**
 * ชนิดไฟล์จาก magic bytes
 * - PDF: `%PDF-` ที่ byte แรก (ไม่ยอมให้มีข้อมูลนำหน้าเพื่อกันไฟล์ที่ซ่อนเนื้อหาชนิดอื่นไว้ข้างหน้า)
 * - JPEG: FF D8 FF
 * - PNG: 89 50 4E 47 0D 0A 1A 0A
 */
export function detectFileKind(buf: Buffer): FileKind | undefined {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'PDF';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'JPEG';
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'PNG';
  return undefined;
}

/** อักขระควบคุม และอักขระกลับทิศทาง (ใช้ปลอมนามสกุล เช่น "invoice\u202Efdp.exe") */
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const MAX_NAME = 260;

/** ตัด path และอักขระอันตรายออกจากชื่อไฟล์ของ client จำกัดความยาวโดยเก็บนามสกุลไว้ */
export function sanitizeFileName(raw: string): string {
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(UNSAFE_CHARS, '').normalize('NFC').trim();
  if (!base || base === '.' || base === '..') return 'document';
  if (base.length <= MAX_NAME) return base;
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : '';
  return base.slice(0, MAX_NAME - ext.length) + ext;
}

export interface UploadPolicy {
  maxBytes: number;
  allowedTypes: readonly FileType[];
}

export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface InspectedFile {
  fileName: string;
  fileType: FileType;
  mimeType: string;
  size: number;
}

const formatMb = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

/** ตรวจไฟล์ทั้งหมด ไม่ผ่าน = AppError (400 / 413 / 415) พร้อมข้อความไทย */
export function inspectUpload(file: IncomingFile | undefined, policy: UploadPolicy): InspectedFile {
  if (!file) throw AppError.badRequest('กรุณาแนบไฟล์ในช่อง file (multipart/form-data)', 'FILE_REQUIRED');
  const size = file.buffer.length;
  if (size === 0) throw AppError.badRequest('ไฟล์ว่างเปล่า', 'FILE_EMPTY');
  if (size > policy.maxBytes) throw new AppError(413, 'FILE_TOO_LARGE', `ขนาดไฟล์เกิน ${formatMb(policy.maxBytes)}`);

  const fileName = sanitizeFileName(file.originalname);
  const allowed = policy.allowedTypes.map((t) => t.toLowerCase()).join(', ');
  const ext = fileName.includes('.') ? fileName.split('.').pop()!.toUpperCase() : '';
  const fileType = SUPPORTED_FILE_TYPES.find((t) => t === ext);
  if (!fileType || !policy.allowedTypes.includes(fileType)) {
    throw new AppError(415, 'FILE_TYPE_NOT_ALLOWED', `ไม่รองรับไฟล์ .${ext.toLowerCase() || '?'} (รองรับ ${allowed})`);
  }

  const kind = detectFileKind(file.buffer);
  if (!kind) {
    throw new AppError(415, 'FILE_SIGNATURE_INVALID', 'เนื้อไฟล์ไม่ใช่ PDF, JPG หรือ PNG จริง (ไฟล์อาจเสียหรือถูกเปลี่ยนนามสกุล)');
  }
  if (KIND_OF_TYPE[fileType] !== kind) {
    throw new AppError(415, 'FILE_SIGNATURE_MISMATCH', `นามสกุล .${ext.toLowerCase()} ไม่ตรงกับเนื้อไฟล์ซึ่งเป็น ${kind}`);
  }

  const clientMime = (file.mimetype ?? '').split(';')[0]!.trim().toLowerCase();
  if (!UNKNOWN_MIMES.includes(clientMime) && !CLIENT_MIMES[kind].includes(clientMime)) {
    throw new AppError(415, 'FILE_MIME_MISMATCH', `ชนิดไฟล์ที่ส่งมา (${clientMime}) ไม่ตรงกับเนื้อไฟล์ซึ่งเป็น ${kind}`);
  }

  return { fileName, fileType, mimeType: MIME_OF_KIND[kind], size };
}
