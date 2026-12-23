import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import sql from 'mssql';
import { assertSafeDatabaseName } from '../../scripts/lib/dbScript.js';
import { buildMssqlConfig, type Db, type Queryable } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';

/**
 * DB test ใช้ Database ใน backend/.env (ต้องชื่อขึ้นต้นด้วย PASS_AI_SO)
 * ทุก test อยู่ใน transaction เดียวแล้ว rollback เสมอ จึงไม่มีข้อมูลค้าง (รวม AuditLogs และ NumberCounters)
 * ไม่มี .env หรือยังไม่ได้ migrate = ข้าม test กลุ่มนี้
 */
const envFile = path.resolve(import.meta.dirname, '../../.env');

export function loadDbTestConfig(): sql.config | undefined {
  if (!existsSync(envFile)) return undefined;
  const fileValues = dotenv.parse(readFileSync(envFile));
  const env = parseEnv({ ...fileValues, NODE_ENV: 'test' });
  assertSafeDatabaseName(env.DB_NAME);
  return { ...buildMssqlConfig(env, 'PASS-AI-SO-TEST'), pool: { min: 0, max: 2 } };
}

/** Db ที่ทุกคำสั่งวิ่งใน transaction ของ test, transaction ซ้อนใช้ savepoint */
export class TxDb implements Db {
  private seq = 0;
  constructor(readonly tx: sql.Transaction) {}

  run<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return fn(this.tx);
  }

  async transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    const sp = `sp${++this.seq}`;
    await this.tx.request().batch(`SAVE TRANSACTION ${sp}`);
    try {
      return await fn(this.tx);
    } catch (err) {
      const state = await this.tx.request().query<{ s: number }>('SELECT XACT_STATE() AS s');
      if (state.recordset[0]?.s === 1) await this.tx.request().batch(`ROLLBACK TRANSACTION ${sp}`);
      throw err;
    }
  }
}

/** requires = ตารางที่ test ต้องใช้ และ migration ที่สร้างตารางนั้น (ยังไม่ได้ migrate = ข้าม test พร้อมเหตุผล) */
export async function connectTestPool(
  config: sql.config,
  requires: { table: string; migration: string } = { table: 'UserSessions', migration: '0005' },
): Promise<sql.ConnectionPool> {
  const pool = await new sql.ConnectionPool(config).connect();
  const r = await pool
    .request()
    .input('table', sql.NVarChar(200), `dbo.${requires.table}`)
    .query<{ db: string; ready: number | null }>(`SELECT DB_NAME() AS db, OBJECT_ID(@table, N'U') AS ready`);
  const row = r.recordset[0];
  if (!row || row.db.toLowerCase() !== String(config.database).toLowerCase()) {
    await pool.close();
    throw new Error(`ต่อแล้วไม่ได้อยู่ใน ${String(config.database)} หยุด test`);
  }
  if (row.ready == null) {
    await pool.close();
    throw new Error(`ยังไม่ได้รัน migration ${requires.migration} (${requires.table}) ให้รัน npm run migrate ก่อน`);
  }
  // migration ที่แก้ตารางเดิม (เช่น 0007 เพิ่มคอลัมน์ใน Documents) ตรวจจากตารางไม่ได้ จึงตรวจ SchemaMigrations ด้วย
  const applied = await pool
    .request()
    .input('v', sql.VarChar(20), requires.migration)
    .query<{ n: number }>('SELECT COUNT(*) AS n FROM dbo.SchemaMigrations WHERE [Version] = @v');
  if (!applied.recordset[0]?.n) {
    await pool.close();
    throw new Error(`ยังไม่ได้รัน migration ${requires.migration} ให้รัน npm run migrate ก่อน`);
  }
  return pool;
}

/** เปิด transaction ใหม่ให้แต่ละ test และ rollback ตอนจบ */
export async function withRollback<T>(pool: sql.ConnectionPool, fn: (db: TxDb) => Promise<T>): Promise<T> {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    // มีโปรแกรมอื่นถือ lock ค้าง (เช่น transaction ที่เปิดค้างใน SSMS) ให้ล้มเร็วพร้อมข้อความชัด แทนรอจน timeout
    await tx.request().batch('SET LOCK_TIMEOUT 5000');
    return await fn(new TxDb(tx));
  } finally {
    await tx.rollback().catch(() => undefined);
  }
}
