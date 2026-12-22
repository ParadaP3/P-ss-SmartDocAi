import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { changePasswordBody, loginBody } from '../validators/auth.validators.js';
import { userBody, userStatusBody } from '../validators/user.validators.js';

const apiError = z
  .object({
    success: z.literal(false),
    data: z.null(),
    message: z.string().meta({ example: 'เชื่อมต่อฐานข้อมูลไม่ได้' }),
    code: z.string().meta({ example: 'DB_UNAVAILABLE' }),
    requestId: z.string(),
  })
  .meta({ id: 'ApiError' });

const healthResponse = z
  .object({
    success: z.literal(true),
    data: z.object({ status: z.literal('ok'), db: z.literal('up') }),
  })
  .meta({ id: 'HealthResponse' });

/** สร้างเอกสาร OpenAPI ทุก phase เพิ่ม path ของตัวเองที่นี่ */
export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    description: 'session token จาก POST /api/auth/login (BE-3)',
  });

  registry.registerPath({
    method: 'get',
    path: '/api/health',
    tags: ['System'],
    summary: 'ตรวจว่า API และ Database พร้อมใช้งาน',
    responses: {
      200: { description: 'พร้อมใช้งาน', content: { 'application/json': { schema: healthResponse } } },
      503: { description: 'เชื่อมต่อ Database ไม่ได้', content: { 'application/json': { schema: apiError } } },
    },
  });

  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const ok = (description: string) => ({ description, ...json(z.object({ success: z.literal(true), data: z.unknown() })) });
  const errors = {
    400: { description: 'ข้อมูลไม่ถูกต้อง', ...json(apiError) },
    401: { description: 'ไม่มี session หรือหมดอายุ', ...json(apiError) },
    403: { description: 'ไม่มีสิทธิ์ หรือต้องเปลี่ยนรหัสผ่านชั่วคราวก่อน', ...json(apiError) },
  };
  const secured = { security: [{ bearerAuth: [] }] };
  const idParam = z.object({ id: z.string().meta({ example: 'USR-01' }) });

  registry.registerPath({
    method: 'post', path: '/api/auth/login', tags: ['Auth'], summary: 'เข้าสู่ระบบ (rate limit ต่อ IP, ล็อกบัญชีเมื่อผิดหลายครั้ง)',
    request: { body: json(loginBody) },
    responses: { 200: ok('LoginResponse { token, user }'), 400: errors[400], 401: { description: 'Username/Password ผิด, บัญชีถูกล็อกหรือถูกระงับ', ...json(apiError) }, 429: { description: 'เกิน rate limit', ...json(apiError) } },
  });
  registry.registerPath({ method: 'post', path: '/api/auth/logout', tags: ['Auth'], summary: 'ออกจากระบบ (ยกเลิก session)', ...secured, responses: { 200: ok('data = null'), 401: errors[401] } });
  registry.registerPath({ method: 'get', path: '/api/auth/me', tags: ['Auth'], summary: 'ผู้ใช้ปัจจุบันและ role ล่าสุด', ...secured, responses: { 200: ok('AuthUser'), 401: errors[401] } });
  registry.registerPath({
    method: 'post', path: '/api/auth/change-password', tags: ['Auth'], summary: 'เปลี่ยนรหัสผ่านตัวเอง (ยกเลิก session อื่น)', ...secured,
    request: { body: json(changePasswordBody) }, responses: { 200: ok('data = null'), 400: errors[400], 401: errors[401] },
  });
  registry.registerPath({ method: 'get', path: '/api/users', tags: ['Users'], summary: 'รายชื่อผู้ใช้ (Admin)', ...secured, responses: { 200: ok('User[]'), 401: errors[401], 403: errors[403] } });
  registry.registerPath({ method: 'post', path: '/api/users', tags: ['Users'], summary: 'เพิ่มผู้ใช้ (Admin) ยังไม่มีรหัสผ่านจนกว่าจะ Reset Password', ...secured, request: { body: json(userBody) }, responses: { 201: ok('data = null'), 400: errors[400], 403: errors[403], 409: { description: 'Username ซ้ำ', ...json(apiError) } } });
  registry.registerPath({ method: 'put', path: '/api/users/{id}', tags: ['Users'], summary: 'แก้ไขผู้ใช้ (Admin) เปลี่ยน role แล้วยกเลิก session ของผู้ใช้นั้น', ...secured, request: { params: idParam, body: json(userBody) }, responses: { 200: ok('data = null'), 400: errors[400], 403: errors[403], 404: { description: 'ไม่พบผู้ใช้', ...json(apiError) }, 409: { description: 'เปลี่ยน role ตัวเอง หรือจะไม่เหลือ Admin', ...json(apiError) } } });
  registry.registerPath({ method: 'put', path: '/api/users/{id}/status', tags: ['Users'], summary: 'เปิด/ปิดบัญชี (Admin)', ...secured, request: { params: idParam, body: json(userStatusBody) }, responses: { 200: ok('data = null'), 403: errors[403], 409: { description: 'ปิดบัญชีตัวเอง หรือจะไม่เหลือ Admin', ...json(apiError) } } });
  registry.registerPath({ method: 'post', path: '/api/users/{id}/reset-password', tags: ['Users'], summary: 'ออกรหัสผ่านชั่วคราว (Admin) แสดงครั้งเดียว', ...secured, request: { params: idParam }, responses: { 200: ok('{ temporaryPassword }'), 403: errors[403], 404: { description: 'ไม่พบผู้ใช้', ...json(apiError) } } });
  registry.registerPath({ method: 'get', path: '/api/settings', tags: ['Workspace'], summary: 'ค่าระบบ (ทุก role, ไม่มีค่า secret)', ...secured, responses: { 200: ok('AppSettings'), 401: errors[401] } });
  registry.registerPath({ method: 'get', path: '/api/dashboard', tags: ['Workspace'], summary: 'Dashboard แบบย่อ (ตัวเลขจริงใน BE-10)', ...secured, request: { query: z.object({ from: z.string().optional(), to: z.string().optional() }) }, responses: { 200: ok('DashboardData'), 401: errors[401] } });
  registry.registerPath({ method: 'get', path: '/api/notifications', tags: ['Workspace'], summary: 'การแจ้งเตือน (ว่างจนถึง BE-10)', ...secured, responses: { 200: ok('AppNotification[]'), 401: errors[401] } });
  registry.registerPath({ method: 'post', path: '/api/notifications/read-all', tags: ['Workspace'], summary: 'อ่านทั้งหมด', ...secured, responses: { 200: ok('data = null'), 401: errors[401] } });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'PASS AI Sales Order API',
      version: '0.2.0',
      description: 'สัญญาเต็มอยู่ที่ backend/docs/API_CONTRACT.md',
    },
    servers: [{ url: '/' }],
  });
}
