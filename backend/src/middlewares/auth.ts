import type { Request, RequestHandler } from 'express';
import { hasPermission, type Permission } from '../domain/permissions.js';
import type { AuthService, RequestMeta } from '../services/auth.service.js';
import type { AuthContext } from '../types/express.js';
import { AppError } from '../utils/errors.js';

const BEARER = /^Bearer ([A-Za-z0-9_-]{20,200})$/;

/** ตรวจ Authorization: Bearer <token> กับ UserSessions ไม่ผ่าน = 401 */
export function authenticate(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const m = BEARER.exec(req.headers.authorization ?? '');
    if (!m?.[1]) throw AppError.unauthorized('กรุณาเข้าสู่ระบบ', 'UNAUTHENTICATED');
    const ctx = await auth.authenticate(m[1]);
    if (!ctx) throw AppError.unauthorized('Session หมดอายุหรือถูกยกเลิก กรุณาเข้าสู่ระบบใหม่', 'SESSION_EXPIRED');
    req.auth = ctx;
    req.log = req.log.child({ user: ctx.username });
    next();
  };
}

/** ผู้ใช้ที่ต้องเปลี่ยนรหัสผ่านชั่วคราวใช้ได้เฉพาะ /auth/* จนกว่าจะเปลี่ยน */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (req.auth?.mustChangePassword) {
    throw AppError.forbidden('กรุณาเปลี่ยนรหัสผ่านชั่วคราวก่อนใช้งาน', 'PASSWORD_CHANGE_REQUIRED');
  }
  next();
};

/** ต้องมีทุก permission ที่ระบุ ไม่มี = 403 (ใช้หลัง authenticate เสมอ) */
export function authorize(...permissions: Permission[]): RequestHandler {
  if (permissions.length === 0) throw new Error('authorize() ต้องระบุ permission อย่างน้อย 1 ตัว');
  const handler: RequestHandler = (req, _res, next) => {
    const ctx = req.auth;
    if (!ctx) throw AppError.unauthorized('กรุณาเข้าสู่ระบบ', 'UNAUTHENTICATED');
    const missing = permissions.filter((p) => !hasPermission(ctx.role, p));
    if (missing.length > 0) {
      req.log.warn({ role: ctx.role, missing }, 'ไม่มีสิทธิ์');
      throw AppError.forbidden();
    }
    next();
  };
  // ให้ test ตรวจได้ว่าทุก route ประกาศ permission (tests/integration/authz.test.ts)
  return Object.assign(handler, { requiredPermissions: permissions });
}

export function requireAuth(req: Request): AuthContext {
  if (!req.auth) throw AppError.unauthorized('กรุณาเข้าสู่ระบบ', 'UNAUTHENTICATED');
  return req.auth;
}

export function requestMeta(req: Request): RequestMeta {
  const ua = req.headers['user-agent'];
  return { ip: req.ip ?? null, userAgent: typeof ua === 'string' ? ua : null, requestId: String(req.id ?? '') || null };
}

/** ห้าม cache response ที่มี token หรือรหัสผ่าน */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
