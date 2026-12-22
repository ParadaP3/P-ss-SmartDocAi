import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import type { Env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { buildOpenApiDocument } from './openapi/document.js';
import { healthRoutes } from './routes/health.routes.js';
import { HealthService, type DbPing } from './services/health.service.js';

export interface AppDeps {
  env: Pick<Env, 'NODE_ENV' | 'CORS_ORIGINS' | 'SWAGGER_ENABLED'>;
  logger: Logger;
  pingDb: DbPing;
}

/** สร้าง Express app โดยไม่ listen (test เรียกตัวนี้ตรงด้วย supertest) */
export function createApp({ env, logger, pingDb }: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  // axios ส่ง status[]=A&status[]=B ต้องใช้ parser แบบ extended (API_CONTRACT.md ข้อ 1)
  app.set('query parser', 'extended');
  // ตั้ง trust proxy เมื่อวางหลัง IIS/reverse proxy ใน BE-11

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

  const api = express.Router();
  api.use(healthRoutes(new HealthService(pingDb, logger)));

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

  api.use(notFoundHandler);
  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
