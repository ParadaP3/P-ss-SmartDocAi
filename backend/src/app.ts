import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import type { Db } from './config/db.js';
import type { Env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { limiter } from './middlewares/rateLimit.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { buildOpenApiDocument } from './openapi/document.js';
import { authRoutes } from './routes/auth.routes.js';
import { healthRoutes } from './routes/health.routes.js';
import { protectedRoutes } from './routes/protected.routes.js';
import { AuthService } from './services/auth.service.js';
import { DashboardService } from './services/dashboard.service.js';
import { DocumentService } from './services/document.service.js';
import { ProcessingService } from './services/processing.service.js';
import { HealthService, type DbPing } from './services/health.service.js';
import { SettingsService } from './services/settings.service.js';
import { UserService } from './services/user.service.js';

export type AppEnv = Pick<
  Env,
  | 'NODE_ENV'
  | 'CORS_ORIGINS'
  | 'SWAGGER_ENABLED'
  | 'SESSION_IDLE_MINUTES'
  | 'SESSION_MAX_HOURS'
  | 'LOGIN_MAX_ATTEMPTS'
  | 'LOGIN_LOCK_MINUTES'
  | 'LOGIN_RATE_LIMIT_MAX'
  | 'LOGIN_RATE_LIMIT_WINDOW_MINUTES'
>;

export interface AppDeps {
  env: AppEnv;
  logger: Logger;
  db: Db;
  pingDb: DbPing;
}

/** สร้าง Express app โดยไม่ listen (test เรียกตัวนี้ตรงด้วย supertest) */
export function createApp({ env, logger, db, pingDb }: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  // axios ส่ง status[]=A&status[]=B ต้องใช้ parser แบบ extended (API_CONTRACT.md ข้อ 1)
  app.set('query parser', 'extended');
  // ตั้ง trust proxy เมื่อวางหลัง IIS/reverse proxy ใน BE-11 (rate limit ใช้ IP ของ client)

  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const auth = new AuthService(db, env, logger);
  const settings = new SettingsService(db);
  const documents = new DocumentService(db, settings);
  const services = {
    auth,
    users: new UserService(db),
    settings,
    dashboard: new DashboardService(pingDb),
    documents,
    processing: new ProcessingService(db, settings, documents),
  };
  const loginLimiter = limiter({
    windowMinutes: env.LOGIN_RATE_LIMIT_WINDOW_MINUTES,
    max: env.LOGIN_RATE_LIMIT_MAX,
    message: 'พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่',
  });
  const passwordLimiter = limiter({
    windowMinutes: env.LOGIN_RATE_LIMIT_WINDOW_MINUTES,
    max: env.LOGIN_RATE_LIMIT_MAX,
    message: 'เปลี่ยนรหัสผ่านบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่',
  });

  const api = express.Router();
  api.use(healthRoutes(new HealthService(pingDb, logger)));
  api.use(authRoutes(auth, loginLimiter, passwordLimiter));

  if (env.SWAGGER_ENABLED && env.NODE_ENV !== 'production') {
    const doc = buildOpenApiDocument();
    api.get('/docs.json', (_req, res) => {
      res.json(doc);
    });
    // Swagger UI ใช้ inline script/style จึงผ่อน CSP เฉพาะ path นี้
    api.use(
      '/docs',
      helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'", "'unsafe-inline'"] } } }),
      swaggerUi.serve,
      swaggerUi.setup(doc, { customSiteTitle: 'PASS AI SO API' }),
    );
  }

  // ทุกอย่างหลังจากนี้ต้อง login (path ที่ไม่มีอยู่จะได้ 401 ก่อน ถ้ามี session จึงได้ 404)
  api.use(protectedRoutes(services));
  api.use(notFoundHandler);
  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
