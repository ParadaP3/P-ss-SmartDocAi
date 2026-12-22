import { Router, type RequestHandler } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { authenticate, noStore } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.service.js';

/** /auth/login ไม่ต้อง login ส่วนที่เหลือต้องมี session (ใช้ได้แม้ยังต้องเปลี่ยนรหัสผ่าน) */
export function authRoutes(auth: AuthService, loginLimiter: RequestHandler, passwordLimiter: RequestHandler): Router {
  const c = authController(auth);
  const router = Router();
  router.use('/auth', noStore);
  router.post('/auth/login', loginLimiter, c.login);
  router.post('/auth/logout', authenticate(auth), c.logout);
  router.get('/auth/me', authenticate(auth), c.me);
  router.post('/auth/change-password', passwordLimiter, authenticate(auth), c.changePassword);
  return router;
}
