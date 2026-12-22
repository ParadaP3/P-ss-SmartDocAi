import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { inspectUpload, MAX_UPLOAD_BYTES, SUPPORTED_FILE_TYPES } from '../../src/domain/uploadPolicy.js';
import { errorHandler } from '../../src/middlewares/errorHandler.js';
import { uploadSingleFile } from '../../src/middlewares/upload.js';
import { EXE, PDF } from '../fixtures/files.js';

/**
 * ทดสอบชั้นรับไฟล์ (Multer memoryStorage + inspectUpload) โดยไม่แตะ Database
 * เส้นทางเต็มผ่าน API จริง (login, สิทธิ์, บันทึก DB) อยู่ใน tests/db/documents.db.test.ts
 */
function uploadApp() {
  const app = express();
  const log = pino({ level: 'silent' });
  app.use((req, _res, next) => {
    req.log = log;
    next();
  });
  app.post('/upload', uploadSingleFile, (req, res) => {
    const info = inspectUpload(req.file, { maxBytes: MAX_UPLOAD_BYTES, allowedTypes: SUPPORTED_FILE_TYPES });
    res.json({ success: true, data: { ...info, bytes: req.file!.buffer.length } });
  });
  app.use(errorHandler);
  return app;
}

describe('รับไฟล์อัปโหลด (ไม่แตะ Database)', () => {
  it('PDF ถูกต้อง: อ่านเข้าหน่วยความจำ ชื่อไฟล์ภาษาไทยไม่เพี้ยน', async () => {
    const res = await request(uploadApp()).post('/upload').attach('file', PDF, { filename: 'ใบสั่งซื้อ-001.pdf', contentType: 'application/pdf' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ fileName: 'ใบสั่งซื้อ-001.pdf', fileType: 'PDF', mimeType: 'application/pdf', size: PDF.length, bytes: PDF.length });
  });

  it('ไฟล์เกิน 20 MB: 413 (ตัดตั้งแต่ Multer)', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(MAX_UPLOAD_BYTES + 1 - PDF.length + 1)]);
    const res = await request(uploadApp()).post('/upload').attach('file', big, { filename: 'big.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ success: false, code: 'FILE_TOO_LARGE' });
  });

  it('ขนาดพอดี 20 MB: ผ่าน', async () => {
    const exact = Buffer.concat([PDF, Buffer.alloc(MAX_UPLOAD_BYTES - PDF.length)]);
    const res = await request(uploadApp()).post('/upload').attach('file', exact, { filename: 'exact.pdf' });
    expect(res.status).toBe(200);
    expect(res.body.data.size).toBe(MAX_UPLOAD_BYTES);
  });

  it('ไฟล์ปลอมนามสกุล: 415', async () => {
    const res = await request(uploadApp()).post('/upload').attach('file', EXE, { filename: 'invoice.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(415);
    expect(res.body.code).toBe('FILE_SIGNATURE_INVALID');
  });

  it('สองไฟล์ หรือชื่อช่องผิด: 400', async () => {
    const two = await request(uploadApp()).post('/upload').attach('file', PDF, 'a.pdf').attach('file', PDF, 'b.pdf');
    expect(two.status).toBe(400);
    expect(two.body.code).toBe('FILE_FIELD_INVALID');
    const wrong = await request(uploadApp()).post('/upload').attach('document', PDF, 'a.pdf');
    expect(wrong.status).toBe(400);
  });

  it('ไม่ใช่ multipart (JSON) หรือไม่มีไฟล์: 400 FILE_REQUIRED', async () => {
    const json = await request(uploadApp()).post('/upload').send({ fileName: 'a.pdf', sha256: 'x' });
    expect(json.status).toBe(400);
    expect(json.body.code).toBe('FILE_REQUIRED');
    const noFile = await request(uploadApp()).post('/upload').field('sha256', 'abc');
    expect(noFile.body.code).toBe('FILE_REQUIRED');
  });

  it('multipart เสีย: 400 ไม่ใช่ 500', async () => {
    const res = await request(uploadApp())
      .post('/upload')
      .set('Content-Type', 'multipart/form-data; boundary=XYZ')
      .send('--XYZ\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n%PDF-1.7');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('MULTIPART_INVALID');
  });
});
