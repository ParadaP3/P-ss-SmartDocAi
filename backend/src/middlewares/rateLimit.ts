import { rateLimit } from 'express-rate-limit';
import { fail } from '../utils/response.js';

/** จำกัดจำนวนครั้งต่อ IP (เก็บในหน่วยความจำ: ใช้ได้กับ API process เดียว) */
export function limiter(opts: { windowMinutes: number; max: number; message: string }) {
  return rateLimit({
    windowMs: opts.windowMinutes * 60_000,
    limit: opts.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'RATE_LIMITED', opts.message),
  });
}
