/**
 * npm run seed  ใส่ข้อมูลตั้งต้น รันซ้ำได้ ไม่ทับค่าที่ผู้ใช้แก้แล้ว
 * 1. SQL ใน database/seeds (roles, system settings)
 * 2. ผู้ใช้ dev 1 คนต่อ role (ข้ามเมื่อ NODE_ENV=production) รหัสผ่านจาก SEED_*_PASSWORD ใน .env
 */
import path from 'node:path';
import sql from 'mssql';
import { backendRoot, EnvValidationError } from '../src/config/index.js';
import { connectForScript, describeError, runInTransaction } from './lib/dbScript.js';
import { seedDevUsers } from './lib/devUsers.js';
import { loadSeeds } from './lib/sqlFiles.js';

async function main(): Promise<void> {
  const seeds = loadSeeds(path.join(backendRoot(), 'database', 'seeds'));
  const { env, pool } = await connectForScript('PASS-AI-SO-SEED');
  try {
    const t = await pool.request().query<{ ok: number | null }>(`SELECT OBJECT_ID(N'dbo.UserSessions', N'U') AS ok`);
    if (t.recordset[0]?.ok == null) throw new Error('ยังรัน migration ไม่ครบ ให้รัน npm run migrate ก่อน');
    console.log(`Database: ${env.DB_NAME}`);
    for (const s of seeds) {
      process.stdout.write(`seed ${s.fileName} ... `);
      await runInTransaction(pool, s.batches);
      console.log('สำเร็จ');
    }

    if (env.NODE_ENV === 'production') {
      console.log('NODE_ENV=production: ไม่สร้างผู้ใช้ dev');
      return;
    }
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const log = await seedDevUsers(tx, process.env);
      await tx.commit();
      for (const line of log) console.log(`ผู้ใช้ dev: ${line}`);
    } catch (err) {
      await tx.rollback().catch(() => undefined);
      throw err;
    }
  } finally {
    await pool.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof EnvValidationError ? err.message : `seed ล้มเหลว: ${describeError(err)}`);
  process.exit(1);
});
