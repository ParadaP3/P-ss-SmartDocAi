import { buildMssqlConfig, Database, PoolDb } from './config/db.js';
import { EnvValidationError, loadEnv } from './config/index.js';
import { createLogger } from './config/logger.js';
import { createApp } from './app.js';

function main(): void {
  const env = loadEnv();
  const logger = createLogger(env);
  const db = new Database(buildMssqlConfig(env));

  const app = createApp({ env, logger, db: new PoolDb(db), pingDb: () => db.ping() });
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, db: `${env.DB_SERVER}:${env.DB_INSTANCE ?? env.DB_PORT}/${env.DB_NAME}`, swagger: env.SWAGGER_ENABLED },
      `API พร้อมที่ http://localhost:${env.PORT}/api`,
    );
  });

  // เชื่อม DB ล่วงหน้า ถ้าไม่ได้ให้ API ทำงานต่อ (/api/health จะตอบ 503 จนกว่าจะต่อได้)
  db.getPool().catch((err: unknown) => logger.error({ err }, 'เชื่อมต่อ SQL Server ไม่ได้'));

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'กำลังปิด API');
    const force = setTimeout(() => process.exit(1), 10_000).unref();
    server.close(() => {
      db.close()
        .catch((err: unknown) => logger.error({ err }, 'ปิด connection pool ไม่สำเร็จ'))
        .finally(() => {
          clearTimeout(force);
          process.exit(0);
        });
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

try {
  main();
} catch (err) {
  if (err instanceof EnvValidationError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
