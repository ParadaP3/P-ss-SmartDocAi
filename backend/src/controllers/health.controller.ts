import type { RequestHandler } from 'express';
import type { HealthService, HealthStatus } from '../services/health.service.js';
import { fail, ok } from '../utils/response.js';

export function healthController(service: HealthService): RequestHandler {
  return async (_req, res) => {
    if (await service.isDbUp()) {
      ok<HealthStatus>(res, { status: 'ok', db: 'up' });
    } else {
      fail(res, 503, 'DB_UNAVAILABLE', 'เชื่อมต่อฐานข้อมูลไม่ได้');
    }
  };
}
