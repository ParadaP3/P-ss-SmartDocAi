import type { Logger } from 'pino';

export interface HealthStatus {
  status: 'ok';
  db: 'up';
}

export type DbPing = () => Promise<boolean>;

const DB_CHECK_TIMEOUT_MS = 5000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`DB health check เกิน ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class HealthService {
  constructor(
    private readonly pingDb: DbPing,
    private readonly logger: Logger,
    private readonly timeoutMs = DB_CHECK_TIMEOUT_MS,
  ) {}

  /** คืน true ถ้าเชื่อม Database ได้ ไม่ throw (error จริง log ฝั่ง Server เท่านั้น) */
  async isDbUp(): Promise<boolean> {
    try {
      return await withTimeout(this.pingDb(), this.timeoutMs);
    } catch (err) {
      this.logger.warn({ err }, 'DB health check ไม่ผ่าน');
      return false;
    }
  }
}
