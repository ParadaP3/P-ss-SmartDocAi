import pino from 'pino';
import { createApp, type AppEnv } from '../src/app.js';
import type { Db } from '../src/config/db.js';
import type { DbPing } from '../src/services/health.service.js';

export const validEnv = {
  NODE_ENV: 'test',
  CORS_ORIGINS: 'http://localhost:5173',
  DB_SERVER: 'localhost',
  DB_NAME: 'PASS_AI_SO_TEST',
  DB_USER: 'tester',
  DB_PASSWORD: 'not-a-real-password',
} satisfies NodeJS.ProcessEnv;

export const silentLogger = pino({ level: 'silent' });

export const testAppEnv: AppEnv = {
  NODE_ENV: 'test',
  CORS_ORIGINS: ['http://localhost:5173'],
  SWAGGER_ENABLED: false,
  SESSION_IDLE_MINUTES: 60,
  SESSION_MAX_HOURS: 12,
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_LOCK_MINUTES: 15,
  LOGIN_RATE_LIMIT_MAX: 1000,
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: 15,
};

/** Db ที่ห้ามถูกเรียก: test ที่ไม่ควรแตะ Database จะ fail ทันทีถ้ามีโค้ดไปเรียก */
export const noDb: Db = {
  run: () => Promise.reject(new Error('test นี้ไม่ควรเรียก Database')),
  transaction: () => Promise.reject(new Error('test นี้ไม่ควรเรียก Database')),
};

export function buildTestApp(
  pingDb: DbPing = async () => true,
  overrides: Partial<AppEnv> = {},
  db: Db = noDb,
) {
  return createApp({ env: { ...testAppEnv, ...overrides }, logger: silentLogger, db, pingDb });
}
