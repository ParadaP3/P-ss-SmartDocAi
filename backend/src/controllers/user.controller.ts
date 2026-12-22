import type { RequestHandler } from 'express';
import { requestMeta, requireAuth } from '../middlewares/auth.js';
import type { UserService } from '../services/user.service.js';
import { created, ok } from '../utils/response.js';
import { userBody, userIdParams, userStatusBody } from '../validators/user.validators.js';

export function userController(users: UserService) {
  const list: RequestHandler = async (_req, res) => {
    ok(res, await users.list());
  };
  const create: RequestHandler = async (req, res) => {
    await users.create(requireAuth(req), userBody.parse(req.body), requestMeta(req));
    created(res, null);
  };
  const update: RequestHandler = async (req, res) => {
    const { id } = userIdParams.parse(req.params);
    await users.update(requireAuth(req), id, userBody.parse(req.body), requestMeta(req));
    ok(res, null);
  };
  const setStatus: RequestHandler = async (req, res) => {
    const { id } = userIdParams.parse(req.params);
    await users.setActive(requireAuth(req), id, userStatusBody.parse(req.body).active, requestMeta(req));
    ok(res, null);
  };
  const resetPassword: RequestHandler = async (req, res) => {
    const { id } = userIdParams.parse(req.params);
    ok(res, await users.resetPassword(requireAuth(req), id, requestMeta(req)));
  };
  return { list, create, update, setStatus, resetPassword };
}
