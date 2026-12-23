import sql from 'mssql';
import type { Queryable } from '../config/db.js';

/** ค่าตาม frontend/src/types/audit.ts + DOWNLOAD (CHECK ใน migration 0003) + CANCEL (migration 0007) */
export type AuditAction =
  | 'LOGIN' | 'LOGOUT' | 'UPLOAD' | 'AI_EXTRACT' | 'MAPPING' | 'EDIT' | 'VALIDATE' | 'SUBMIT'
  | 'APPROVE' | 'REJECT' | 'RETURN' | 'AUTO_APPROVED' | 'POST_SAP' | 'VERIFY_SAP' | 'RETRY'
  | 'USER' | 'SETTINGS' | 'DOWNLOAD' | 'CANCEL';

export type AuditResult = 'SUCCESS' | 'FAILED' | 'WARNING';

export interface AuditEntry {
  username: string;
  action: AuditAction;
  result: AuditResult;
  documentId?: string | null;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  remark?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
}

const cut = (v: string | null | undefined, max: number) => (v == null ? null : v.length > max ? `${v.slice(0, max - 1)}…` : v);

/** AuditLogs แก้หรือลบไม่ได้ (trigger) ห้ามใส่รหัสผ่านหรือ secret ลงในค่าใดก็ตาม */
export async function insertAudit(q: Queryable, e: AuditEntry): Promise<void> {
  await q
    .request()
    .input('username', sql.VarChar(50), cut(e.username, 50) ?? 'system')
    .input('action', sql.VarChar(20), e.action)
    .input('documentId', sql.BigInt, e.documentId ?? null)
    .input('fieldName', sql.NVarChar(200), cut(e.fieldName, 200))
    .input('oldValue', sql.NVarChar(1000), cut(e.oldValue, 1000))
    .input('newValue', sql.NVarChar(1000), cut(e.newValue, 1000))
    .input('result', sql.VarChar(7), e.result)
    .input('remark', sql.NVarChar(1000), cut(e.remark, 1000))
    .input('requestId', sql.VarChar(50), cut(e.requestId, 50))
    .input('ipAddress', sql.VarChar(45), cut(e.ipAddress, 45))
    .query(`INSERT INTO dbo.AuditLogs (Username, [Action], DocumentId, FieldName, OldValue, NewValue, Result, Remark, RequestId, IpAddress)
            VALUES (@username, @action, @documentId, @fieldName, @oldValue, @newValue, @result, @remark, @requestId, @ipAddress)`);
}
