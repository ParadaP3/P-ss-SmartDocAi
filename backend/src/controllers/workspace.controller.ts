import type { RequestHandler } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import type { DashboardService } from '../services/dashboard.service.js';
import type { SettingsService } from '../services/settings.service.js';
import { ok } from '../utils/response.js';
import { dashboardQuery } from '../validators/dashboard.validators.js';

/** endpoint แบบย่อของ BE-3 (ตัวเต็ม: settings ใน BE-9, dashboard และ notifications ใน BE-10) */
export function workspaceController(settings: SettingsService, dashboard: DashboardService) {
  const getSettings: RequestHandler = async (req, res) => {
    ok(res, await settings.get(requireAuth(req).role));
  };
  const getDashboard: RequestHandler = async (req, res) => {
    const { from, to } = dashboardQuery.parse({ from: req.query.from, to: req.query.to });
    ok(res, await dashboard.get({ from, to }));
  };
  const listNotifications: RequestHandler = (_req, res) => {
    ok(res, []);
  };
  const readAllNotifications: RequestHandler = (_req, res) => {
    ok(res, null);
  };
  /** GET /customers แบบย่อ: คืน [] จนกว่าจะมี SAP cache ใน BE-7 */
  const listCustomers: RequestHandler = (_req, res) => {
    ok(res, []);
  };
  return { getSettings, getDashboard, listNotifications, readAllNotifications, listCustomers };
}
