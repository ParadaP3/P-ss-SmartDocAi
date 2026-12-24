import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { buildMssqlConfig, Database, PoolDb } from './config/db.js';
import { EnvValidationError, loadEnv } from './config/index.js';
import { createLogger } from './config/logger.js';
import { MockAiProvider } from './integrations/ai/mockAiProvider.js';
import { SettingsService } from './services/settings.service.js';
import { ProcessingWorker } from './workers/processingWorker.js';

/**
 * Processing Worker แยก process จาก API (npm run worker)
 * รันหลายตัวพร้อมกันได้ แต่ละตัวทำทีละงาน การหยิบงานกันซ้ำด้วย lock ใน SQL Server
 */
async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env).child({ service: 'pass-ai-so-worker' });
  const db = new Database(buildMssqlConfig(env, 'PASS-AI-SO-WORKER'));
  const workerId = `${os.hostname()}:${process.pid}:${randomBytes(2).toString('hex')}`.slice(0, 100);
  const pool = new PoolDb(db);

  const worker = new ProcessingWorker(pool, new SettingsService(pool), new MockAiProvider(env.MOCK_AI_DELAY_MS), logger, {
    workerId,
    leaseSeconds: env.WORKER_LEASE_SECONDS,
    jobTimeoutMs: env.WORKER_JOB_TIMEOUT_SECONDS * 1000,
    pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
    pdfMinTextChars: env.PDF_MIN_TEXT_CHARS,
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'กำลังหยุด worker (ทำงานที่ค้างอยู่ให้จบก่อน)');
    worker.stop();
    // งานที่ไม่จบภายในเวลา lock จะถูก worker ตัวอื่นกู้คืนอยู่แล้ว
    setTimeout(() => process.exit(1), env.WORKER_JOB_TIMEOUT_SECONDS * 1000 + 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  logger.info(
    { workerId, db: `${env.DB_SERVER}:${env.DB_INSTANCE ?? env.DB_PORT}/${env.DB_NAME}`, ai: env.AI_PROVIDER, pollMs: env.WORKER_POLL_INTERVAL_MS },
    'เริ่ม Processing Worker',
  );
  await worker.start();
  await db.close();
}

main().catch((err: unknown) => {
  if (err instanceof EnvValidationError) {
    console.error(err.message);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});
