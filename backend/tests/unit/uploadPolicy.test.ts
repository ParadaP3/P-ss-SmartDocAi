import { describe, expect, it } from 'vitest';
import { contentDisposition } from '../../src/controllers/document.controller.js';
import {
  detectFileKind,
  inspectUpload,
  MAX_UPLOAD_BYTES,
  sanitizeFileName,
  SUPPORTED_FILE_TYPES,
  type IncomingFile,
  type UploadPolicy,
} from '../../src/domain/uploadPolicy.js';
import { AppError } from '../../src/utils/errors.js';
import { EXE, JPEG, PDF, PNG } from '../fixtures/files.js';


const policy: UploadPolicy = { maxBytes: MAX_UPLOAD_BYTES, allowedTypes: SUPPORTED_FILE_TYPES };
const file = (originalname: string, buffer: Buffer, mimetype = 'application/octet-stream'): IncomingFile => ({
  originalname,
  buffer,
  mimetype,
  size: buffer.length,
});

function errorOf(fn: () => unknown): AppError {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e;
    throw e;
  }
  throw new Error('ควร throw');
}

describe('detectFileKind (magic bytes)', () => {
  it('รู้จัก PDF, JPEG, PNG', () => {
    expect(detectFileKind(PDF)).toBe('PDF');
    expect(detectFileKind(JPEG)).toBe('JPEG');
    expect(detectFileKind(PNG)).toBe('PNG');
  });
  it('ไม่รู้จักไฟล์อื่น ไฟล์สั้น หรือ %PDF ที่ไม่อยู่ต้นไฟล์', () => {
    expect(detectFileKind(EXE)).toBeUndefined();
    expect(detectFileKind(Buffer.from('%PD'))).toBeUndefined();
    expect(detectFileKind(Buffer.concat([Buffer.from('junk'), PDF]))).toBeUndefined();
    expect(detectFileKind(Buffer.alloc(0))).toBeUndefined();
  });
});

describe('inspectUpload', () => {
  it('ไฟล์ถูกต้อง: MIME มาจาก signature ไม่ใช่จาก client, เก็บนามสกุลตามที่ส่ง (JPG/JPEG)', () => {
    expect(inspectUpload(file('po.pdf', PDF, 'application/pdf'), policy)).toEqual({ fileName: 'po.pdf', fileType: 'PDF', mimeType: 'application/pdf', size: PDF.length });
    expect(inspectUpload(file('scan.JPG', JPEG, 'image/jpeg'), policy).fileType).toBe('JPG');
    expect(inspectUpload(file('scan.jpeg', JPEG), policy)).toMatchObject({ fileType: 'JPEG', mimeType: 'image/jpeg' });
    expect(inspectUpload(file('a.png', PNG, 'image/png'), policy).mimeType).toBe('image/png');
  });

  it('ไม่มีไฟล์ = 400, ไฟล์ว่าง = 400', () => {
    expect(errorOf(() => inspectUpload(undefined, policy))).toMatchObject({ status: 400, code: 'FILE_REQUIRED' });
    expect(errorOf(() => inspectUpload(file('a.pdf', Buffer.alloc(0)), policy))).toMatchObject({ status: 400, code: 'FILE_EMPTY' });
  });

  it('ไฟล์เกินกำหนด = 413 (ตามค่า Settings ที่ต่ำกว่า 20 MB ด้วย)', () => {
    const big = Buffer.concat([PDF, Buffer.alloc(MAX_UPLOAD_BYTES)]);
    expect(errorOf(() => inspectUpload(file('big.pdf', big), policy))).toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' });
    const small: UploadPolicy = { ...policy, maxBytes: 10 };
    const e = errorOf(() => inspectUpload(file('a.pdf', PDF), small));
    expect(e).toMatchObject({ status: 413 });
  });

  it('ไฟล์ปลอมนามสกุล: exe เปลี่ยนชื่อเป็น .pdf = 415', () => {
    expect(errorOf(() => inspectUpload(file('invoice.pdf', EXE, 'application/pdf'), policy))).toMatchObject({ status: 415, code: 'FILE_SIGNATURE_INVALID' });
  });

  it('นามสกุลไม่ตรงกับเนื้อไฟล์: PDF ที่ตั้งชื่อ .png = 415', () => {
    expect(errorOf(() => inspectUpload(file('po.png', PDF), policy))).toMatchObject({ status: 415, code: 'FILE_SIGNATURE_MISMATCH' });
  });

  it('นามสกุลไม่รองรับ หรือไม่มีนามสกุล = 415', () => {
    expect(errorOf(() => inspectUpload(file('po.exe', PDF), policy))).toMatchObject({ status: 415, code: 'FILE_TYPE_NOT_ALLOWED' });
    expect(errorOf(() => inspectUpload(file('po', PDF), policy))).toMatchObject({ status: 415, code: 'FILE_TYPE_NOT_ALLOWED' });
    expect(errorOf(() => inspectUpload(file('po.pdf.exe', PDF), policy))).toMatchObject({ status: 415 });
  });

  it('นามสกุลที่ Settings ปิดไว้ = 415 แม้ระบบรองรับ', () => {
    const pdfOnly: UploadPolicy = { ...policy, allowedTypes: ['PDF'] };
    expect(errorOf(() => inspectUpload(file('a.png', PNG), pdfOnly))).toMatchObject({ status: 415, code: 'FILE_TYPE_NOT_ALLOWED' });
  });

  it('MIME จาก client ขัดกับเนื้อไฟล์ = 415, ว่างหรือ octet-stream ยอมรับ', () => {
    expect(errorOf(() => inspectUpload(file('a.pdf', PDF, 'text/html'), policy))).toMatchObject({ status: 415, code: 'FILE_MIME_MISMATCH' });
    expect(errorOf(() => inspectUpload(file('a.png', PNG, 'image/jpeg'), policy))).toMatchObject({ status: 415 });
    expect(inspectUpload(file('a.pdf', PDF, ''), policy).fileType).toBe('PDF');
  });
});

describe('sanitizeFileName', () => {
  it('ตัด path ทั้ง / และ \\', () => {
    expect(sanitizeFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFileName('C:\\Users\\a\\PO.pdf')).toBe('PO.pdf');
  });
  it('ลบอักขระควบคุมและอักขระกลับทิศทาง (ปลอมนามสกุล)', () => {
    expect(sanitizeFileName('invoice\u202Efdp.exe')).toBe('invoicefdp.exe');
    expect(sanitizeFileName('a\u0000b\nc.pdf')).toBe('abc.pdf');
  });
  it('เก็บชื่อภาษาไทย และตัดชื่อยาวโดยเก็บนามสกุล', () => {
    expect(sanitizeFileName('ใบสั่งซื้อ ลูกค้า.pdf')).toBe('ใบสั่งซื้อ ลูกค้า.pdf');
    const long = sanitizeFileName(`${'ก'.repeat(400)}.pdf`);
    expect(long.length).toBe(260);
    expect(long.endsWith('.pdf')).toBe(true);
  });
  it('ชื่อว่างหรือ . / .. ได้ชื่อกลาง', () => {
    expect(sanitizeFileName('')).toBe('document');
    expect(sanitizeFileName('..')).toBe('document');
    expect(sanitizeFileName('dir/')).toBe('document');
  });
});

describe('contentDisposition', () => {
  it('ชื่อไทย: มี filename สำรองแบบ ASCII และ filename* แบบ UTF-8', () => {
    const v = contentDisposition('attachment', 'ใบสั่งซื้อ (1).pdf');
    expect(v).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    expect(decodeURIComponent(v.split("UTF-8''")[1]!)).toBe('ใบสั่งซื้อ (1).pdf');
    expect(v.split("UTF-8''")[1]).not.toMatch(/[()' ]/);
  });
  it('เครื่องหมาย " และ \\ ไม่ทำให้ header แตก', () => {
    expect(contentDisposition('inline', 'a"b\\c.pdf')).toBe(`inline; filename="a_b_c.pdf"; filename*=UTF-8''a%22b%5Cc.pdf`);
  });
});
