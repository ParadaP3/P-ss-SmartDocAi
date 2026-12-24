import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertSafeDatabaseName } from '../../scripts/lib/dbScript.js';
import { checksumOf, loadMigrations, loadSeeds, planMigrations, splitBatches } from '../../scripts/lib/sqlFiles.js';

const root = path.resolve(import.meta.dirname, '../..');

describe('migration files', () => {
  it('แยก batch ตามบรรทัด GO', () => {
    const sqlText = 'CREATE TABLE a (x int);\r\nGO\r\n-- comment only\r\ngo -- trailing\nCREATE TRIGGER t ON a AFTER INSERT AS SELECT 1;\n  GO  \n';
    expect(splitBatches(sqlText)).toEqual(['CREATE TABLE a (x int);', 'CREATE TRIGGER t ON a AFTER INSERT AS SELECT 1;']);
  });

  it('ไม่แยกคำว่า GO ที่อยู่กลางบรรทัด', () => {
    expect(splitBatches("SELECT 'GO' AS x; -- GO\nSELECT 1")).toHaveLength(1);
  });

  it('checksum ไม่เปลี่ยนเมื่อ git แปลง CRLF/LF หรือมี BOM', () => {
    expect(checksumOf('a\r\nb')).toEqual(checksumOf('a\nb'));
    expect(checksumOf('\uFEFFa\nb')).toEqual(checksumOf('a\nb'));
    expect(checksumOf('a\nb')).not.toEqual(checksumOf('a\nc'));
  });

  it('migration เรียงลำดับและสร้างตารางครบ', () => {
    const files = loadMigrations(path.join(root, 'database', 'migrations'));
    expect(files.map((f) => f.version)).toEqual(['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008']);
    const all = files.flatMap((f) => f.batches).join('\n');
    for (const table of ['NumberCounters', 'Users', 'Roles', 'UserRoles', 'SystemSettings', 'AuditLogs', 'UserSessions', 'Documents', 'DocumentFiles', 'ProcessingQueue', 'DocumentExtractions', 'JobLogs']) {
      expect(all).toContain(`CREATE TABLE dbo.${table}`);
    }
    // ไฟล์ซ้ำห้ามซ้ำกับเอกสารที่ยังมีผล แต่ซ้ำกับเอกสาร REJECTED ได้ (0006)
    expect(all).toMatch(/CREATE UNIQUE INDEX UQ_Documents_Sha256 ON dbo\.Documents \(Sha256\) WHERE \[Status\] <> 'REJECTED'/);
    expect(all).toContain('Content     varbinary(max)');
    // 0007: เอกสาร CANCELLED ก็อัปโหลดซ้ำได้ (สร้าง index ใหม่หลัง DROP ของเดิม)
    const last = all.lastIndexOf('CREATE UNIQUE INDEX UQ_Documents_Sha256');
    expect(all.indexOf('DROP INDEX UQ_Documents_Sha256')).toBeLessThan(last);
    expect(all.slice(last)).toMatch(/^CREATE UNIQUE INDEX UQ_Documents_Sha256 ON dbo\.Documents \(Sha256\)\s+WHERE \[Status\] <> 'REJECTED' AND \[Status\] <> 'CANCELLED';/);
    for (const v of ["'CANCELLED'))", "'CANCELLED'));", "'DOWNLOAD', 'CANCEL'));"]) expect(all).toContain(v);
    // CREATE TRIGGER ต้องเป็น batch แรกของตัวเอง
    expect(files.flatMap((f) => f.batches).some((b) => b.startsWith('-- Audit Log') && b.includes('CREATE TRIGGER'))).toBe(true);
  });

  it('seed มี roles 4 ตัว และ approvalEnabled = true', () => {
    const text = loadSeeds(path.join(root, 'database', 'seeds')).flatMap((s) => s.batches).join('\n');
    for (const role of ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN']) expect(text).toContain(`'${role}'`);
    expect(text).toMatch(/'approval\.approvalEnabled',\s*N'true'/);
    expect(text).not.toMatch(/'(sap|ai)\./);
  });

  it('วางแผน: รันเฉพาะที่ยังไม่รัน และหยุดเมื่อไฟล์เดิมถูกแก้', () => {
    const files = loadMigrations(path.join(root, 'database', 'migrations'));
    const [first, second] = files;
    if (!first || !second) throw new Error('ต้องมี migration');
    const ok = planMigrations(files, [{ version: '0001', checksum: first.checksum }]);
    expect(ok.problems).toEqual([]);
    expect(ok.pending.map((f) => f.version)).toEqual(['0002', '0003', '0004', '0005', '0006', '0007', '0008']);

    const changed = planMigrations(files, [{ version: '0001', checksum: Buffer.alloc(32) }]);
    expect(changed.problems[0]).toContain('checksum ไม่ตรง');

    const missing = planMigrations(files, [{ version: '0009', checksum: Buffer.alloc(32) }]);
    expect(missing.problems.join()).toContain('ไม่มีไฟล์');

    const outOfOrder = planMigrations(files, [{ version: '0002', checksum: second.checksum }]);
    expect(outOfOrder.problems.join()).toContain('0001');
  });

  it('ยอมรันเฉพาะ Database ของ PASS', () => {
    expect(() => assertSafeDatabaseName('PASS_AI_SO_DEV')).not.toThrow();
    expect(() => assertSafeDatabaseName('pass_ai_so_test')).not.toThrow();
    for (const bad of ['master', 'msdb', 'SAP_COMPANY_TEST_DB', 'SBO_DEMO', 'PASS_AI_SO_DEV;DROP', 'XPASS_AI_SO']) {
      expect(() => assertSafeDatabaseName(bad)).toThrow();
    }
  });
});
