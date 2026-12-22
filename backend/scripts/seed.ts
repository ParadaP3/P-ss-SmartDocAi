/**
 * npm run seed  ใส่ข้อมูลตั้งต้น (roles, system settings) รันซ้ำได้ ไม่ทับค่าที่ผู้ใช้แก้แล้ว
 * ผู้ใช้ dev สำหรับทดสอบ login เพิ่มใน BE-3 (รหัสผ่านอ่านจาก .env)
 */
import path from 'node:path';
import { backendRoot, EnvValidationError } from '../src/config/index.js';
import { connectForScript, describeError, runInTransaction } from './lib/dbScript.js';
import { loadSeeds } from './lib/sqlFiles.js';

async function main(): Promise<void> {
  const seeds = loadSeeds(path.join(backendRoot(), 'database', 'seeds'));
  const { env, pool } = await connectForScript('PASS-AI-SO-SEED');
  try {
    const t = await pool.request().query<{ ok: number | null }>(`SELECT OBJECT_ID(N'dbo.SchemaMigrations', N'U') AS ok`);
    if (t.recordset[0]?.ok == null) throw new Error('ยังไม่ได้รัน migration ให้รัน npm run migrate ก่อน');
    console.log(`Database: ${env.DB_NAME}`);
    for (const s of seeds) {
      process.stdout.write(`seed ${s.fileName} ... `);
      await runInTransaction(pool, s.batches);
      console.log('สำเร็จ');
    }
  } finally {
    await pool.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof EnvValidationError ? err.message : `seed ล้มเหลว: ${describeError(err)}`);
  process.exit(1);
});
