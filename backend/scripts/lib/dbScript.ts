import sql from 'mssql';
import { buildMssqlConfig } from '../../src/config/db.js';
import { loadEnv, type Env } from '../../src/config/index.js';

const SYSTEM_DATABASES = new Set(['master', 'model', 'msdb', 'tempdb', 'distribution']);

/**
 * ตรวจก่อนแตะ Database: ชื่อต้องขึ้นต้นด้วย PASS_AI_SO และต่อแล้วต้องอยู่ใน Database นั้นจริง
 * กันการรัน migration ใส่ Database อื่นบน Server เดียวกัน (เช่น SAP Company DB)
 */
export function assertSafeDatabaseName(name: string): void {
  if (SYSTEM_DATABASES.has(name.toLowerCase())) throw new Error(`ห้ามรันกับ system database: ${name}`);
  if (!/^PASS_AI_SO(_[A-Z0-9]+)*$/i.test(name)) {
    throw new Error(`DB_NAME=${name} ไม่ใช่ Database ของ PASS (ต้องขึ้นต้นด้วย PASS_AI_SO เช่น PASS_AI_SO_DEV)`);
  }
}

export async function connectForScript(appName: string): Promise<{ env: Env; pool: sql.ConnectionPool }> {
  const env = loadEnv();
  assertSafeDatabaseName(env.DB_NAME);
  const pool = await new sql.ConnectionPool({ ...buildMssqlConfig(env, appName), pool: { min: 0, max: 1 } }).connect();
  const r = await pool.request().query<{ db: string }>('SELECT DB_NAME() AS db');
  const current = r.recordset[0]?.db ?? '';
  if (current.toLowerCase() !== env.DB_NAME.toLowerCase()) {
    await pool.close();
    throw new Error(`ต่อแล้วอยู่ใน Database "${current}" ไม่ใช่ "${env.DB_NAME}" หยุดเพื่อไม่แตะ Database อื่น`);
  }
  return { env, pool };
}

export async function runInTransaction(pool: sql.ConnectionPool, batches: string[], after?: (tx: sql.Transaction) => Promise<void>) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    for (const batch of batches) await new sql.Request(tx).batch(batch);
    if (after) await after(tx);
    await tx.commit();
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // SQL Server อาจ rollback ไปแล้วเองเมื่อ error รุนแรง
    }
    throw err;
  }
}

export function describeError(err: unknown): string {
  if (err instanceof Error) {
    const e = err as Error & { number?: number; lineNumber?: number; originalError?: { message?: string } };
    const parts = [e.message];
    if (e.number) parts.push(`(SQL error ${e.number}${e.lineNumber ? `, บรรทัด ${e.lineNumber}` : ''})`);
    return parts.join(' ');
  }
  return String(err);
}
