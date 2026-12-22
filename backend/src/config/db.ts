import sql from 'mssql';
import type { Env } from './env.js';

export type DbConfig = Pick<
  Env,
  | 'DB_SERVER'
  | 'DB_PORT'
  | 'DB_INSTANCE'
  | 'DB_NAME'
  | 'DB_USER'
  | 'DB_PASSWORD'
  | 'DB_ENCRYPT'
  | 'DB_TRUST_SERVER_CERTIFICATE'
  | 'DB_POOL_MAX'
  | 'DB_CONNECT_TIMEOUT_MS'
  | 'DB_REQUEST_TIMEOUT_MS'
>;

export function buildMssqlConfig(env: DbConfig, appName = 'PASS-AI-SO-API'): sql.config {
  return {
    server: env.DB_SERVER,
    // named instance ใช้ SQL Browser หา port เอง จึงไม่ส่ง port
    ...(env.DB_INSTANCE ? {} : { port: env.DB_PORT }),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectionTimeout: env.DB_CONNECT_TIMEOUT_MS,
    requestTimeout: env.DB_REQUEST_TIMEOUT_MS,
    pool: { min: 0, max: env.DB_POOL_MAX, idleTimeoutMillis: 30_000 },
    options: {
      encrypt: env.DB_ENCRYPT,
      trustServerCertificate: env.DB_TRUST_SERVER_CERTIFICATE,
      ...(env.DB_INSTANCE ? { instanceName: env.DB_INSTANCE } : {}),
      appName,
      enableArithAbort: true,
    },
  };
}

/**
 * connection pool ตัวเดียวต่อ process
 * ทุกคำสั่ง SQL ต้องส่งค่าผ่าน request.input() (parameterized) ห้ามต่อ string
 */
export class Database {
  private pool: sql.ConnectionPool | undefined;
  private connecting: Promise<sql.ConnectionPool> | undefined;

  constructor(private readonly config: sql.config) {}

  async getPool(): Promise<sql.ConnectionPool> {
    if (this.pool?.connected) return this.pool;
    if (!this.connecting) {
      const pool = new sql.ConnectionPool(this.config);
      this.connecting = pool
        .connect()
        .then((p) => {
          this.pool = p;
          return p;
        })
        .finally(() => {
          this.connecting = undefined;
        });
    }
    return this.connecting;
  }

  /** ใช้กับ /api/health: คืน true ถ้า query ง่าย ๆ ผ่าน และเป็น Database ที่ตั้งค่าไว้จริง */
  async ping(): Promise<boolean> {
    const pool = await this.getPool();
    const result = await pool.request().query<{ ok: number; db: string }>('SELECT 1 AS ok, DB_NAME() AS db');
    const row = result.recordset[0];
    return row?.ok === 1 && row.db.toLowerCase() === String(this.config.database).toLowerCase();
  }

  async close(): Promise<void> {
    const pool = this.pool;
    this.pool = undefined;
    if (pool) await pool.close();
  }
}

/** สิ่งที่สร้าง request ได้: ConnectionPool หรือ Transaction (repository รับตัวนี้เพื่อใช้ได้ทั้งในและนอก transaction) */
export interface Queryable {
  request(): sql.Request;
}

/**
 * จุดเดียวที่ service ใช้เข้าถึง Database
 * - run: คำสั่งเดี่ยวนอก transaction
 * - transaction: หลายคำสั่งที่ต้องสำเร็จหรือล้มเหลวพร้อมกัน
 */
export interface Db {
  run<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
}

export class PoolDb implements Db {
  constructor(private readonly database: Database) {}

  async run<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return fn(await this.database.getPool());
  }

  async transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    const tx = new sql.Transaction(await this.database.getPool());
    await tx.begin();
    let aborted = false;
    // SQL Server อาจ rollback เองเมื่อ error รุนแรง (เช่น THROW ใน trigger)
    tx.on('rollback', (abort: boolean) => {
      aborted = abort;
    });
    try {
      const result = await fn(tx);
      await tx.commit();
      return result;
    } catch (err) {
      if (!aborted) {
        try {
          await tx.rollback();
        } catch {
          // rollback ไปแล้ว
        }
      }
      throw err;
    }
  }
}

/** เลข error ของ SQL Server ที่ใช้แปลงเป็นข้อความให้ผู้ใช้ */
export const SqlErrorNumber = {
  uniqueConstraint: 2627,
  uniqueIndex: 2601,
} as const;

export function isUniqueViolation(err: unknown): boolean {
  const n = (err as { number?: number } | null)?.number;
  return n === SqlErrorNumber.uniqueConstraint || n === SqlErrorNumber.uniqueIndex;
}
