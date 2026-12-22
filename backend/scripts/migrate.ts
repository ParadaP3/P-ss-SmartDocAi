/**
 * npm run migrate          รัน migration ที่ยังไม่ได้รันใน backend/database/migrations
 * npm run migrate:status   แสดงสถานะอย่างเดียว ไม่แก้ Database
 *
 * แต่ละไฟล์รันใน transaction ของตัวเอง ถ้าพังจะ rollback ไฟล์นั้นและหยุด
 * ไฟล์ที่รันแล้วห้ามแก้ (ตรวจด้วย checksum) ให้สร้างไฟล์เลขถัดไปแทน
 */
import path from 'node:path';
import sql from 'mssql';
import { backendRoot, EnvValidationError } from '../src/config/index.js';
import { connectForScript, describeError, runInTransaction } from './lib/dbScript.js';
import { loadMigrations, planMigrations, type AppliedMigration } from './lib/sqlFiles.js';

const statusOnly = process.argv.includes('--status');

async function ensureMigrationTable(pool: sql.ConnectionPool): Promise<void> {
  await pool.request().batch(`
IF OBJECT_ID(N'dbo.SchemaMigrations', N'U') IS NULL
CREATE TABLE dbo.SchemaMigrations (
    [Version]  varchar(20)   NOT NULL,
    [Name]     nvarchar(200) NOT NULL,
    Checksum   binary(32)    NOT NULL,
    AppliedAt  datetime2(3)  NOT NULL CONSTRAINT DF_SchemaMigrations_AppliedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_SchemaMigrations PRIMARY KEY ([Version])
);`);
}

async function readApplied(pool: sql.ConnectionPool): Promise<AppliedMigration[]> {
  const exists = await pool.request().query<{ ok: number | null }>(`SELECT OBJECT_ID(N'dbo.SchemaMigrations', N'U') AS ok`);
  if (exists.recordset[0]?.ok == null) return [];
  const r = await pool.request().query<{ Version: string; Checksum: Buffer }>('SELECT [Version], Checksum FROM dbo.SchemaMigrations ORDER BY [Version]');
  return r.recordset.map((row) => ({ version: row.Version, checksum: row.Checksum }));
}

async function reportServer(pool: sql.ConnectionPool): Promise<boolean> {
  const r = await pool.request().query<{ version: string; edition: string; collation: string; dbCollation: string; rcsi: boolean }>(`
SELECT CAST(SERVERPROPERTY('ProductVersion') AS varchar(50)) AS version,
       CAST(SERVERPROPERTY('Edition') AS varchar(100)) AS edition,
       CAST(SERVERPROPERTY('Collation') AS varchar(100)) AS collation,
       CAST(DATABASEPROPERTYEX(DB_NAME(), 'Collation') AS varchar(100)) AS dbCollation,
       is_read_committed_snapshot_on AS rcsi
FROM sys.databases WHERE name = DB_NAME()`);
  const s = r.recordset[0];
  if (!s) return false;
  console.log(`SQL Server ${s.version} (${s.edition})`);
  console.log(`Collation: server ${s.collation}, database ${s.dbCollation}${s.collation !== s.dbCollation ? '  ⚠ ไม่ตรงกัน อาจมีปัญหากับ temp table' : ''}`);
  console.log(`READ_COMMITTED_SNAPSHOT: ${s.rcsi ? 'ON' : 'OFF'}`);
  return s.rcsi;
}

/** DB_SCHEMA.md ข้อ 1 ให้เปิด RCSI ทำใน transaction ไม่ได้ และต้องไม่มี connection อื่นเข้า Database อยู่ */
async function enableRcsi(pool: sql.ConnectionPool): Promise<void> {
  try {
    await pool.request().batch('ALTER DATABASE CURRENT SET READ_COMMITTED_SNAPSHOT ON WITH NO_WAIT;');
    console.log('เปิด READ_COMMITTED_SNAPSHOT แล้ว');
  } catch (err) {
    console.warn(`⚠ เปิด READ_COMMITTED_SNAPSHOT ไม่สำเร็จ: ${describeError(err)}`);
    console.warn('  ระบบยังทำงานได้ ให้ผู้ดูแล SQL Server รันเองเมื่อไม่มีผู้ใช้ Database นี้:');
    console.warn('  ALTER DATABASE [<DB_NAME>] SET READ_COMMITTED_SNAPSHOT ON;');
  }
}

async function main(): Promise<void> {
  const files = loadMigrations(path.join(backendRoot(), 'database', 'migrations'));
  const { env, pool } = await connectForScript('PASS-AI-SO-MIGRATE');
  try {
    console.log(`Database: ${env.DB_NAME} @ ${env.DB_SERVER}:${env.DB_INSTANCE ?? env.DB_PORT}`);
    const rcsi = await reportServer(pool);

    const applied = await readApplied(pool);
    const { pending, problems } = planMigrations(files, applied);
    for (const f of files) console.log(`  ${pending.includes(f) ? '[ ]' : '[x]'} ${f.fileName}`);
    if (problems.length > 0) {
      throw new Error(`พบปัญหา ไม่รัน migration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    }
    if (statusOnly) {
      console.log(`รอรัน ${pending.length} ไฟล์`);
      return;
    }

    if (!rcsi) await enableRcsi(pool);
    await ensureMigrationTable(pool);
    if (pending.length === 0) {
      console.log('ไม่มี migration ใหม่');
      return;
    }
    for (const f of pending) {
      process.stdout.write(`รัน ${f.fileName} ... `);
      await runInTransaction(pool, f.batches, async (tx) => {
        await new sql.Request(tx)
          .input('version', sql.VarChar(20), f.version)
          .input('name', sql.NVarChar(200), f.name)
          .input('checksum', sql.VarBinary(32), f.checksum)
          .query('INSERT INTO dbo.SchemaMigrations ([Version], [Name], Checksum) VALUES (@version, @name, @checksum)');
      }).catch((err: unknown) => {
        console.log('ล้มเหลว (rollback แล้ว)');
        throw err;
      });
      console.log('สำเร็จ');
    }
    console.log(`รัน migration ${pending.length} ไฟล์เรียบร้อย ต่อไปรัน npm run seed`);
  } finally {
    await pool.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof EnvValidationError ? err.message : `migrate ล้มเหลว: ${describeError(err)}`);
  process.exit(1);
});
