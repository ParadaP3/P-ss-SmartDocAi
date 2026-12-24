import { Router } from 'express';
import { documentController } from '../controllers/document.controller.js';
import { processingController } from '../controllers/processing.controller.js';
import { userController } from '../controllers/user.controller.js';
import { workspaceController } from '../controllers/workspace.controller.js';
import { authenticate, authorize, noStore, requirePasswordChanged } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.service.js';
import { uploadSingleFile } from '../middlewares/upload.js';
import type { DashboardService } from '../services/dashboard.service.js';
import type { DocumentService } from '../services/document.service.js';
import type { ProcessingService } from '../services/processing.service.js';
import type { SettingsService } from '../services/settings.service.js';
import type { UserService } from '../services/user.service.js';

export interface ProtectedServices {
  auth: AuthService;
  users: UserService;
  settings: SettingsService;
  dashboard: DashboardService;
  documents: DocumentService;
  processing: ProcessingService;
}

/**
 * ทุก route ในนี้ต้องมี session และเปลี่ยนรหัสผ่านชั่วคราวแล้ว
 * และทุก route ต้องประกาศ authorize(...) ของตัวเอง (tests/integration/authz.test.ts ตรวจ)
 */
export function protectedRoutes(s: ProtectedServices): Router {
  const users = userController(s.users);
  const ws = workspaceController(s.settings, s.dashboard);
  const docs = documentController(s.documents);
  const jobs = processingController(s.processing);
  const router = Router();
  router.use(authenticate(s.auth), requirePasswordChanged);

  router.get('/dashboard', authorize('dashboard.view'), ws.getDashboard);
  router.get('/notifications', authorize('notifications.view'), ws.listNotifications);
  router.post('/notifications/read-all', authorize('notifications.view'), ws.readAllNotifications);
  router.get('/settings', authorize('settings.view'), ws.getSettings);
  // รายชื่อลูกค้าจาก SAP cache ทำใน BE-7 ระหว่างนี้คืน [] ให้ตัวกรองหน้า Documents ใช้ได้
  router.get('/customers', authorize('customers.view'), ws.listCustomers);

  // เอกสาร: Sales เห็นเฉพาะของตัวเอง กรองใน DocumentService ทุก endpoint (documentScope)
  // /documents/by-hash ต้องมาก่อน /documents/:id
  router.get('/documents', authorize('documents.view'), docs.list);
  router.get('/documents/by-hash', authorize('documents.upload'), docs.byHash);
  router.post('/documents', authorize('documents.upload'), uploadSingleFile, docs.upload);
  router.get('/documents/:id', authorize('documents.view'), docs.get);
  router.get('/documents/:id/file', authorize('documents.view'), docs.file);
  router.post('/documents/:id/retry', authorize('documents.upload'), docs.retry);
  // ยกเลิก: Reviewer/Approver = 403 ที่นี่, Sales ของคนอื่น = 404 และสถานะตรวจใน DocumentService.cancel
  router.post('/documents/:id/cancel', authorize('documents.cancel'), docs.cancel);

  // Processing Monitor (BE-5): ดูทุกงานและ Retry เฉพาะ Admin (processing.view)
  // ระบุ documentId (SO History) ใช้ได้ทุก role ที่เห็นเอกสารนั้น ตรวจใน ProcessingService.listJobs
  router.get('/processing/jobs', authorize('documents.view'), jobs.list);
  router.post('/processing/jobs/:id/retry', authorize('processing.view'), jobs.retry);

  router.get('/users', authorize('users.manage'), users.list);
  router.post('/users', authorize('users.manage'), users.create);
  router.put('/users/:id', authorize('users.manage'), users.update);
  router.put('/users/:id/status', authorize('users.manage'), users.setStatus);
  router.post('/users/:id/reset-password', authorize('users.manage'), noStore, users.resetPassword);

  return router;
}
