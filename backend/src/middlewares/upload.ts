import type { RequestHandler } from 'express';
import multer from 'multer';
import { MAX_UPLOAD_BYTES } from '../domain/uploadPolicy.js';
import { AppError } from '../utils/errors.js';

/**
 * รับไฟล์เดียวในช่อง `file` เก็บในหน่วยความจำเท่านั้น (memoryStorage) ไม่เขียนลง disk
 * เพดาน 20 MB ตัดที่นี่ก่อนอ่านไฟล์ครบ ส่วนค่าใน Settings ที่ต่ำกว่าตรวจใน inspectUpload()
 * ต้องวางหลัง authenticate + authorize เพื่อไม่ให้ผู้ที่ไม่มีสิทธิ์ส่งไฟล์ใหญ่เข้ามาในหน่วยความจำ
 */
const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 8, headerPairs: 50 },
  // browser ส่งชื่อไฟล์เป็น UTF-8 (ค่าเริ่มต้น latin1 ทำให้ชื่อไฟล์ภาษาไทยเพี้ยน)
  defParamCharset: 'utf8',
}).single('file');

export const uploadSingleFile: RequestHandler = (req, res, next) => {
  parse(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'FILE_TOO_LARGE', `ขนาดไฟล์เกิน ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`));
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(AppError.badRequest('ส่งได้ครั้งละ 1 ไฟล์ในช่อง file', 'FILE_FIELD_INVALID'));
      }
    }
    req.log.warn({ err }, 'multipart ไม่ถูกต้อง');
    return next(AppError.badRequest('รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง', 'MULTIPART_INVALID'));
  });
};
