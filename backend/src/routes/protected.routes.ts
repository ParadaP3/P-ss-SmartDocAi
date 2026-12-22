import { Router } from 'express';
import { userController } from '../controllers/user.controller.js';
import { workspaceController } from '../controllers/workspace.controller.js';
import { authenticate, authorize, noStore, requirePasswordChanged } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.service.js';
import type { DashboardService } from '../services/dashboard.service.js';
import type { SettingsService } from '../services/settings.service.js';
import type { UserService } from '../services/user.service.js';

export interface ProtectedServices {
  auth: AuthService;
  users: UserService;
  settings: SettingsService;
  dashboard: DashboardService;
}

/**
 * ทุก route ในนี้ต้องมี session และเปลี่ยนรหัสผ่านชั่วคราวแล้ว
 * และทุก route ต้องประกาศ authorize(...) ของตัวเอง (tests/integration/authz.test.ts ตรวจ)
 */
export function protectedRoutes(s: ProtectedServices): Router {
  const users = userController(s.users);
  const ws = workspaceController(s.settings, s.dashboard);
  const router = Router();
  router.use(authenticate(s.auth), requirePasswordChanged);

  router.get('/dashboard', authorize('dashboard.view'), ws.getDashboard);
  router.get('/notifications', authorize('notifications.view'), ws.listNotifications);
  router.post('/notifications/read-all', authorize('notifications.view'), ws.readAllNotifications);
  router.get('/settings', authorize('settings.view'), ws.getSettings);

  router.get('/users', authorize('users.manage'), users.list);
  router.post('/users', authorize('users.manage'), users.create);
  router.put('/users/:id', authorize('users.manage'), users.update);
  router.put('/users/:id/status', authorize('users.manage'), users.setStatus);
  router.post('/users/:id/reset-password', authorize('users.manage'), noStore, users.resetPassword);

  return router;
}
