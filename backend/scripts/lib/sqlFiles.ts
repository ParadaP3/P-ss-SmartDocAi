import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface SqlFile {
  version: string;
  name: string;
  fileName: string;
  /** SHA256 ของเนื้อหาหลังแปลง CRLF เป็น LF (git บน Windows อาจแปลงบรรทัดให้) */
  checksum: Buffer;
  batches: string[];
}

const MIGRATION_NAME = /^(\d{4})_([a-z0-9_]+)\.sql$/;
const GO_LINE = /^[ \t]*GO[ \t]*(?:--.*)?$/gim;

export function normalizeSql(content: string): string {
  return content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

export function checksumOf(content: string): Buffer {
  return createHash('sha256').update(normalizeSql(content), 'utf8').digest();
}

/**
 * แยก script เป็น batch ตามบรรทัด GO (แบบเดียวกับ sqlcmd/SSMS)
 * ข้อจำกัด: ไม่ตรวจว่า GO อยู่ใน comment หรือ string ห้ามเขียน GO ไว้บรรทัดเดี่ยวในข้อความ
 */
export function splitBatches(content: string): string[] {
  return normalizeSql(content)
    .split(GO_LINE)
    .map((b) => b.trim())
    .filter((b) => b.replace(/--.*$/gm, '').trim().length > 0);
}

/** อ่าน migration ทั้งหมดเรียงตามเลข ชื่อผิดรูปแบบหรือเลขซ้ำจะ throw */
export function loadMigrations(dir: string): SqlFile[] {
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.sql'));
  const seen = new Map<string, string>();
  const result: SqlFile[] = [];
  for (const fileName of files) {
    const m = MIGRATION_NAME.exec(fileName);
    if (!m) throw new Error(`ชื่อไฟล์ migration ไม่ถูกรูปแบบ NNNN_name.sql: ${fileName}`);
    const [, version = '', name = ''] = m;
    const dup = seen.get(version);
    if (dup) throw new Error(`migration เลข ${version} ซ้ำ: ${dup} และ ${fileName}`);
    seen.set(version, fileName);
    const content = readFileSync(path.join(dir, fileName), 'utf8');
    result.push({ version, name, fileName, checksum: checksumOf(content), batches: splitBatches(content) });
  }
  return result.sort((a, b) => a.version.localeCompare(b.version));
}

export function loadSeeds(dir: string): SqlFile[] {
  return readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.sql'))
    .sort()
    .map((fileName) => {
      const content = readFileSync(path.join(dir, fileName), 'utf8');
      return { version: '', name: fileName, fileName, checksum: checksumOf(content), batches: splitBatches(content) };
    });
}

export interface AppliedMigration {
  version: string;
  checksum: Buffer;
}

/** เทียบกับที่รันแล้ว: ไฟล์ที่รันแล้วถูกแก้ หรือหายไป ถือเป็น error ต้องสร้าง migration ใหม่แทนการแก้ไฟล์เดิม */
export function planMigrations(files: SqlFile[], applied: AppliedMigration[]): { pending: SqlFile[]; problems: string[] } {
  const byVersion = new Map(files.map((f) => [f.version, f]));
  const problems: string[] = [];
  for (const a of applied) {
    const f = byVersion.get(a.version);
    if (!f) problems.push(`migration ${a.version} รันแล้วใน Database แต่ไม่มีไฟล์`);
    else if (!f.checksum.equals(a.checksum)) problems.push(`${f.fileName} ถูกแก้หลังรันแล้ว (checksum ไม่ตรง) ให้สร้าง migration ใหม่แทน`);
  }
  const appliedSet = new Set(applied.map((a) => a.version));
  const pending = files.filter((f) => !appliedSet.has(f.version));
  const lastApplied = applied.map((a) => a.version).sort().at(-1);
  if (lastApplied) {
    for (const p of pending) {
      if (p.version < lastApplied) problems.push(`${p.fileName} มีเลขต่ำกว่า migration ล่าสุดที่รันแล้ว (${lastApplied})`);
    }
  }
  return { pending, problems };
}
