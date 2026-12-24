import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from '../../src/config/env.js';
import { validEnv } from '../helpers.js';

function errorOf(source: NodeJS.ProcessEnv): EnvValidationError {
  try {
    parseEnv(source);
  } catch (err) {
    if (err instanceof EnvValidationError) return err;
    throw err;
  }
  throw new Error('คาดว่าจะ throw');
}

describe('config validation', () => {
  it('ค่าครบ: ได้ค่าเริ่มต้นที่ปลอดภัย', () => {
    const env = parseEnv(validEnv);
    expect(env.PORT).toBe(3000);
    expect(env.DB_PORT).toBe(1433);
    expect(env.DB_ENCRYPT).toBe(true);
    expect(env.DB_TRUST_SERVER_CERTIFICATE).toBe(false);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('ขาดค่าที่จำเป็น: บอกชื่อตัวแปรครบทุกตัว', () => {
    const err = errorOf({ NODE_ENV: 'test' });
    const text = err.issues.join('\n');
    for (const key of ['CORS_ORIGINS', 'DB_SERVER', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
      expect(text).toContain(`${key}: ยังไม่ได้ตั้งค่า`);
    }
    expect(err.message).toContain('backend/.env.example');
  });

  it('ค่าว่าง (KEY=) ถือว่ายังไม่ได้ตั้ง', () => {
    const err = errorOf({ ...validEnv, DB_PASSWORD: '  ' });
    expect(err.issues).toEqual(['DB_PASSWORD: ยังไม่ได้ตั้งค่า']);
  });

  it('ข้อความ error ไม่แสดงรหัสผ่าน', () => {
    const err = errorOf({ ...validEnv, DB_PASSWORD: 'Sup3rSecret!', PORT: 'abc' });
    expect(err.message).not.toContain('Sup3rSecret!');
    expect(err.message).toContain('PORT');
  });

  it('ค่าผิดรูปแบบถูกปฏิเสธ', () => {
    const err = errorOf({ ...validEnv, PORT: '70000', DB_ENCRYPT: 'maybe', CORS_ORIGINS: 'not a url', DB_NAME: 'x;DROP' });
    const keys = err.issues.map((i) => i.split(':')[0]);
    expect(keys).toEqual(expect.arrayContaining(['PORT', 'DB_ENCRYPT', 'CORS_ORIGINS.0', 'DB_NAME']));
  });

  it('อ่านหลาย origin และค่า boolean', () => {
    const env = parseEnv({ ...validEnv, CORS_ORIGINS: 'http://a.local, https://b.local', DB_TRUST_SERVER_CERTIFICATE: 'true', DB_ENCRYPT: '0' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.local', 'https://b.local']);
    expect(env.DB_TRUST_SERVER_CERTIFICATE).toBe(true);
    expect(env.DB_ENCRYPT).toBe(false);
  });

  it('development เปิด Swagger เป็นค่าเริ่มต้น', () => {
    expect(parseEnv({ ...validEnv, NODE_ENV: 'development' }).SWAGGER_ENABLED).toBe(true);
    expect(parseEnv({ ...validEnv, NODE_ENV: 'development', SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
  });

  it('production: ห้าม trustServerCertificate, ห้ามปิด encrypt, ห้ามเปิด Swagger', () => {
    const err = errorOf({ ...validEnv, NODE_ENV: 'production', DB_TRUST_SERVER_CERTIFICATE: 'true', DB_ENCRYPT: 'false', SWAGGER_ENABLED: 'true' });
    const keys = err.issues.map((i) => i.split(':')[0]);
    expect(keys).toEqual(expect.arrayContaining(['DB_TRUST_SERVER_CERTIFICATE', 'DB_ENCRYPT', 'SWAGGER_ENABLED']));
    expect(parseEnv({ ...validEnv, NODE_ENV: 'production' }).SWAGGER_ENABLED).toBe(false);
  });

  it('worker (BE-5): ค่าเริ่มต้น, AI_PROVIDER มีแค่ mock, production ห้ามตั้ง MOCK_AI_DELAY_MS', () => {
    expect(parseEnv(validEnv)).toMatchObject({
      AI_PROVIDER: 'mock', WORKER_POLL_INTERVAL_MS: 5000, WORKER_LEASE_SECONDS: 60, WORKER_JOB_TIMEOUT_SECONDS: 300, PDF_MIN_TEXT_CHARS: 50, MOCK_AI_DELAY_MS: 0,
    });
    expect(errorOf({ ...validEnv, AI_PROVIDER: 'claude' }).issues.join()).toContain('AI_PROVIDER');
    expect(errorOf({ ...validEnv, NODE_ENV: 'production', MOCK_AI_DELAY_MS: '1000' }).issues.join()).toContain('MOCK_AI_DELAY_MS');
  });
});
