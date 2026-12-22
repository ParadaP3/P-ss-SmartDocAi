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

/** รหัสผู้ใช้ เช่น USR-01, USR-123 (ตาม mock ของ Frontend) */
export async function nextUserNo(q: Queryable): Promise<string> {
  return `USR-${String(await nextNumber(q, 'USR', 0)).padStart(2, '0')}`;
}
