import type { Response } from 'express';
import type { ApiError, ApiSuccess } from '../types/api.js';

export function ok<T>(res: Response, data: T, message?: string, status = 200): void {
  const body: ApiSuccess<T> = message === undefined ? { success: true, data } : { success: true, data, message };
  res.status(status).json(body);
}

export function created<T>(res: Response, data: T, message?: string): void {
  ok(res, data, message, 201);
}

export function fail(res: Response, status: number, code: string, message: string): void {
  const body: ApiError = { success: false, data: null, message, code, requestId: String(res.req.id ?? '') };
  res.status(status).json(body);
}
