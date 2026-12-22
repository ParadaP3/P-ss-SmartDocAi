import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { fail } from '../utils/response.js';

/** route ที่ไม่มีอยู่ */
export const notFoundHandler: RequestHandler = (_req, res) => {
  fail(res, 404, 'ROUTE_NOT_FOUND', 'ไม่พบ API ที่เรียก');
};

interface HttpLikeError {
  type?: string;
  status?: number;
  statusCode?: number;
}

/**
 * error handler กลาง: ตอบรูป ApiError เสมอ ไม่ส่ง stack trace หรือข้อความภายในออกไป
 * error ที่ไม่ได้ตั้งใจ (500) จะ log พร้อม stack ฝั่ง Server เท่านั้น
 */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (res.headersSent) {
    req.log?.error({ err }, 'error หลังส่ง header แล้ว');
    res.end();
    return;
  }

  if (err instanceof AppError) {
    if (err.status >= 500) req.log?.error({ err }, err.message);
    fail(res, err.status, err.code, err.message);
    return;
  }

  if (err instanceof ZodError) {
    fail(res, 400, 'VALIDATION_ERROR', 'ข้อมูลที่ส่งมาไม่ถูกต้อง');
    return;
  }

  // error จาก body parser ของ Express
  const httpErr = (typeof err === 'object' && err !== null ? err : {}) as HttpLikeError;
  if (httpErr.type === 'entity.parse.failed') {
    fail(res, 400, 'INVALID_JSON', 'รูปแบบ JSON ไม่ถูกต้อง');
    return;
  }
  if (httpErr.type === 'entity.too.large') {
    fail(res, 413, 'PAYLOAD_TOO_LARGE', 'ข้อมูลที่ส่งมามีขนาดใหญ่เกินกำหนด');
    return;
  }

  req.log?.error({ err }, 'unhandled error');
  fail(res, 500, 'INTERNAL_ERROR', 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่หรือติดต่อผู้ดูแลระบบ');
};
