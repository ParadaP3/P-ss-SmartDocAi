import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { protectedRoutes } from '../../src/routes/protected.routes.js';
import type { AuthService } from '../../src/services/auth.service.js';
import { buildTestApp } from '../helpers.js';

/** endpoint ที่ต้อง login ทั้งหมดของ BE-3 */
const PROTECTED: [string, string][] = [
  ['get', '/api/auth/me'],
  ['post', '/api/auth/logout'],
  ['post', '/api/auth/change-password'],
  ['get', '/api/dashboard'],
  ['get', '/api/notifications'],
  ['post', '/api/notifications/read-all'],
  ['get', '/api/settings'],
  ['get', '/api/users'],
  ['post', '/api/users'],
  ['put', '/api/users/USR-01'],
  ['put', '/api/users/USR-01/status'],
  ['post', '/api/users/USR-01/reset-password'],
  // BE-4
  ['get', '/api/customers'],
  ['get', '/api/documents'],
  ['get', '/api/documents/by-hash'],
  ['post', '/api/documents'],
  ['get', '/api/documents/DOC-2026-0001'],
  ['get', '/api/documents/DOC-2026-0001/file'],
  ['post', '/api/documents/DOC-2026-0001/retry'],
  // BE-4.1
  ['post', '/api/documents/DOC-2026-0001/cancel'],
  // BE-5
  ['get', '/api/processing/jobs'],
  ['post', '/api/processing/jobs/JOB-0001/retry'],
];

describe('ไม่มี session (ไม่แตะ Database)', () => {
  it.each(PROTECTED)('%s %s → 401', async (method, path) => {
    const res = await (request(buildTestApp()) as unknown as Record<string, (p: string) => request.Test>)[method]!(path);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, code: 'UNAUTHENTICATED' });
  });

  it('Authorization ผิดรูปแบบ → 401 โดยไม่ query DB', async () => {
    for (const header of ['Basic abc', 'Bearer', 'Bearer short', `Bearer ${'x'.repeat(300)}`, 'Bearer has space inside token value']) {
      const res = await request(buildTestApp()).get('/api/settings').set('Authorization', header);
      expect(res.status, header).toBe(401);
    }
  });

  it('login: body ผิดรูปแบบ → 400 ข้อความไทย', async () => {
    const res = await request(buildTestApp()).post('/api/auth/login').send({ username: '' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('กรุณากรอก Username');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('login: เกิน rate limit → 429', async () => {
    const app = buildTestApp(async () => true, { LOGIN_RATE_LIMIT_MAX: 2 });
    for (let i = 0; i < 2; i += 1) expect((await request(app).post('/api/auth/login').send({})).status).toBe(400);
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ success: false, code: 'RATE_LIMITED' });
  });
});

describe('ทุก route ที่ต้อง login ประกาศ permission', () => {
  it('protectedRoutes: ทุก route มี authorize()', () => {
    const fake = {} as AuthService;
    type Layer = { route?: { path: string; stack: { handle: { requiredPermissions?: string[] } }[] } };
    const router = protectedRoutes({ auth: fake, users: {} as never, settings: {} as never, dashboard: {} as never, documents: {} as never, processing: {} as never }) as unknown as {
      stack: Layer[];
    };
    const routes = router.stack.filter((l) => l.route);
    expect(routes.length).toBeGreaterThanOrEqual(9);
    for (const layer of routes) {
      const perms = layer.route!.stack.flatMap((s) => s.handle.requiredPermissions ?? []);
      expect(perms.length, layer.route!.path).toBeGreaterThan(0);
    }
  });
});
