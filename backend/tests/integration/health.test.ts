import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { HealthService } from '../../src/services/health.service.js';
import { buildTestApp, silentLogger } from '../helpers.js';

describe('GET /api/health', () => {
  it('DB พร้อม: 200 และรูป ApiResponse', async () => {
    const res = await request(buildTestApp(async () => true)).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok', db: 'up' } });
  });

  it('DB ตอบว่าไม่ใช่ Database ที่ตั้งไว้: 503', async () => {
    const res = await request(buildTestApp(async () => false)).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ success: false, data: null, code: 'DB_UNAVAILABLE' });
  });

  it('DB error: 503 ไม่ส่งรายละเอียด error ภายในออกไป', async () => {
    const res = await request(
      buildTestApp(async () => {
        throw new Error('Login failed for user pass_ai_dev at 10.0.0.5');
      }),
    ).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.message).toBe('เชื่อมต่อฐานข้อมูลไม่ได้');
    expect(JSON.stringify(res.body)).not.toMatch(/pass_ai_dev|10\.0\.0\.5|stack/i);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('DB ค้าง: HealthService ตอบ false เมื่อเกินเวลา', async () => {
    const service = new HealthService(() => new Promise<boolean>(() => {}), silentLogger, 50);
    const started = Date.now();
    expect(await service.isDbUp()).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('ไม่ต้องมี Authorization header', async () => {
    const res = await request(buildTestApp()).get('/api/health');
    expect(res.status).toBe(200);
  });
});
