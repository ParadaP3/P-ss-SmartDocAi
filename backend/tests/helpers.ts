import pino from 'pino';
import { createApp } from '../src/app.js';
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

export function buildTestApp(pingDb: DbPing = async () => true, overrides: { SWAGGER_ENABLED?: boolean; NODE_ENV?: 'development' | 'test' | 'production' } = {}) {
  return createApp({
    env: {
      NODE_ENV: overrides.NODE_ENV ?? 'test',
      CORS_ORIGINS: ['http://localhost:5173'],
      SWAGGER_ENABLED: overrides.SWAGGER_ENABLED ?? false,
    },
    logger: silentLogger,
    pingDb,
  });
}
