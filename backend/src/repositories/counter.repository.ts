import sql from 'mssql';
import type { Queryable } from '../config/db.js';

/** จองเลขถัดไปของ prefix/ปี (ปี 0 = ไม่แยกปี) ต้องเรียกใน transaction */
export async function nextNumber(q: Queryable, prefix: string, year: number): Promise<number> {
  const r = await q
    .request()
    .input('prefix', sql.VarChar(10), prefix)
    .input('year', sql.SmallInt, year)
    .query<{ LastNumber: number }>(`
MERGE dbo.NumberCounters WITH (HOLDLOCK) AS t
USING (SELECT @prefix AS Prefix, @year AS [Year]) AS s ON t.Prefix = s.Prefix AND t.[Year] = s.[Year]
WHEN MATCHED THEN UPDATE SET LastNumber = t.LastNumber + 1
WHEN NOT MATCHED THEN INSERT (Prefix, [Year], LastNumber) VALUES (s.Prefix, s.[Year], 1)
OUTPUT inserted.LastNumber;`);
  const n = r.recordset[0]?.LastNumber;
  if (n === undefined) throw new Error(`จองเลข ${prefix} ไม่สำเร็จ`);
  return n;
}

/** ปีตามเวลา Asia/Bangkok (UTC+7 ไม่มี daylight saving) */
export function bangkokYear(now = new Date()): number {
  return new Date(now.getTime() + 7 * 3600_000).getUTCFullYear();
}

/** เลขเอกสาร เช่น DOC-2026-0001 (เริ่มนับใหม่ทุกปี) */
export async function nextDocumentNo(q: Queryable, now = new Date()): Promise<string> {
  const year = bangkokYear(now);
  return `DOC-${year}-${String(await nextNumber(q, 'DOC', year)).padStart(4, '0')}`;
}

/** เลขงานใน ProcessingQueue เช่น JOB-0001 */
export async function nextJobNo(q: Queryable): Promise<string> {
  return `JOB-${String(await nextNumber(q, 'JOB', 0)).padStart(4, '0')}`;
}

/** รหัสผู้ใช้ เช่น USR-01, USR-123 (ตาม mock ของ Frontend) */
export async function nextUserNo(q: Queryable): Promise<string> {
  return `USR-${String(await nextNumber(q, 'USR', 0)).padStart(2, '0')}`;
}
