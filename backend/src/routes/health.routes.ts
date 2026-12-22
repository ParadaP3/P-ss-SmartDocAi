import { Router } from 'express';
import { healthController } from '../controllers/health.controller.js';
import type { HealthService } from '../services/health.service.js';

/** GET /api/health ไม่ต้อง login (API_CONTRACT.md ข้อ 3) */
export function healthRoutes(service: HealthService): Router {
  const router = Router();
  router.get('/health', healthController(service));
  return router;
}
