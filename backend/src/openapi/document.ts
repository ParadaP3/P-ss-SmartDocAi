import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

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

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'PASS AI Sales Order API',
      version: '0.1.0',
      description: 'สัญญาเต็มอยู่ที่ backend/docs/API_CONTRACT.md',
    },
    servers: [{ url: '/' }],
  });
}
