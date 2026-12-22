import type { Queryable } from '../config/db.js';

export interface SettingRow {
  SettingKey: string;
  SettingValue: string;
  UpdatedBy: string;
  UpdatedAt: Date;
}

export async function listSettings(q: Queryable): Promise<SettingRow[]> {
  const r = await q.request().query<SettingRow>('SELECT SettingKey, SettingValue, UpdatedBy, UpdatedAt FROM dbo.SystemSettings');
  return r.recordset;
}
