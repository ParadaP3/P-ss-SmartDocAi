import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { genRequestId } from '../../src/middlewares/requestLogger.js';
import { buildTestApp } from '../helpers.js';

describe('Express app', () => {
  it('path นอก /api ที่ไม่มี: 404 รูป ApiError', async () => {
    const res = await request(buildTestApp()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, data: null, code: 'ROUTE_NOT_FOUND' });
    expect(typeof res.body.requestId).toBe('string');
  });

  it('JSON เสีย: 400 ไม่มี stack trace', async () => {
    const res = await request(buildTestApp())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, code: 'INVALID_JSON' });
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js|SyntaxError/);
  });

  it('ส่ง X-Request-Id ที่ปลอดภัยกลับไป และสร้างใหม่ถ้ารูปแบบไม่ปลอดภัย', async () => {
    const app = buildTestApp();
    const kept = await request(app).get('/api/health').set('X-Request-Id', 'abc-123');
    expect(kept.headers['x-request-id']).toBe('abc-123');
    const replaced = await request(app).get('/api/health').set('X-Request-Id', '<script>alert(1)</script>');
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(genRequestId).toBeTypeOf('function');
  });

  it('security headers จาก helmet และไม่มี x-powered-by', async () => {
    const res = await request(buildTestApp()).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('CORS: อนุญาตเฉพาะ origin ของ Frontend', async () => {
    const app = buildTestApp();
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const blocked = await request(app).get('/api/health').set('Origin', 'http://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await request(app)
      .options('/api/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-headers']).toContain('Authorization');
  });

  it('Swagger: ปิดไว้ = ต้อง login (401), เปิดใน development = 200', async () => {
    // ปิด Swagger แล้ว /api/docs กลายเป็น path ที่ต้อง login
    expect((await request(buildTestApp()).get('/api/docs/')).status).toBe(401);
    const dev = buildTestApp(async () => true, { SWAGGER_ENABLED: true, NODE_ENV: 'development' });
    const ui = await request(dev).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.text).toContain('swagger');
    const json = await request(dev).get('/api/docs.json');
    expect(json.body.openapi).toBe('3.1.0');
    expect(json.body.paths['/api/health']).toBeDefined();
  });

  it('Swagger ไม่เปิดใน production แม้ตั้ง SWAGGER_ENABLED', async () => {
    const prod = buildTestApp(async () => true, { SWAGGER_ENABLED: true, NODE_ENV: 'production' });
    expect((await request(prod).get('/api/docs/')).status).toBe(401);
  });
});
