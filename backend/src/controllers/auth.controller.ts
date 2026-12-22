import type { RequestHandler } from 'express';
import { requestMeta, requireAuth } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/response.js';
import { changePasswordBody, loginBody } from '../validators/auth.validators.js';

export function authController(auth: AuthService) {
  const login: RequestHandler = async (req, res) => {
    const body = loginBody.parse(req.body);
    ok(res, await auth.login(body, requestMeta(req)));
  };
  const logout: RequestHandler = async (req, res) => {
    await auth.logout(requireAuth(req), requestMeta(req));
    ok(res, null);
  };
  const me: RequestHandler = (req, res) => {
    ok(res, auth.me(requireAuth(req)));
  };
  const changePassword: RequestHandler = async (req, res) => {
    await auth.changePassword(requireAuth(req), changePasswordBody.parse(req.body), requestMeta(req));
    ok(res, null, 'เปลี่ยนรหัสผ่านแล้ว');
  };
  return { login, logout, me, changePassword };
}
