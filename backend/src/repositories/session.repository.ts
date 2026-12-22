import sql from 'mssql';
import type { Queryable } from '../config/db.js';
import type { Role } from '../domain/roles.js';

export type RevokeReason = 'LOGOUT' | 'USER_INACTIVE' | 'ROLE_CHANGED' | 'PASSWORD_RESET' | 'PASSWORD_CHANGED';

export interface SessionPolicy {
  idleMinutes: number;
  maxHours: number;
}

/**
 * อายุ session (Q-1):
 * - ไม่ติ๊ก Remember Me: หมดอายุเมื่อไม่ใช้งานครบ idleMinutes และไม่เกิน maxHours นับจากเวลา login
 * - Remember Me: อยู่ได้ maxHours นับจากเวลา login
 */
export async function createSession(
  q: Queryable,
  s: { tokenHash: Buffer; userId: string; remember: boolean; ip: string | null; userAgent: string | null },
  policy: SessionPolicy,
): Promise<void> {
  await q
    .request()
    .input('hash', sql.VarBinary(32), s.tokenHash)
    .input('userId', sql.BigInt, s.userId)
    .input('remember', sql.Bit, s.remember)
    .input('idle', sql.Int, policy.idleMinutes)
    .input('maxH', sql.Int, policy.maxHours)
    .input('ip', sql.VarChar(45), s.ip?.slice(0, 45) ?? null)
    .input('ua', sql.NVarChar(300), s.userAgent?.slice(0, 300) ?? null)
    .query(`
DECLARE @now datetime2(3) = SYSUTCDATETIME();
INSERT INTO dbo.UserSessions (TokenHash, UserId, Remember, CreatedAt, LastSeenAt, ExpiresAt, IpAddress, UserAgent)
VALUES (@hash, @userId, @remember, @now, @now,
        CASE WHEN @remember = 1 OR @idle >= @maxH * 60 THEN DATEADD(HOUR, @maxH, @now) ELSE DATEADD(MINUTE, @idle, @now) END,
        @ip, @ua);`);
}

export interface ActiveSessionRow {
  SessionId: string;
  UserId: string;
  UserNo: string;
  Username: string;
  FullName: string;
  Email: string;
  RoleCode: Role;
  MustChangePassword: boolean;
  IdleSeconds: number;
}

/** session ที่ใช้ได้: ไม่ถูกยกเลิก ไม่หมดอายุ ผู้ใช้ยัง ACTIVE และมี role */
export async function findActiveSession(q: Queryable, tokenHash: Buffer): Promise<ActiveSessionRow | undefined> {
  const r = await q.request().input('hash', sql.VarBinary(32), tokenHash).query<ActiveSessionRow>(`
SELECT s.SessionId, s.UserId, u.UserNo, u.Username, u.FullName, u.Email, r.RoleCode, u.MustChangePassword,
       DATEDIFF(SECOND, s.LastSeenAt, SYSUTCDATETIME()) AS IdleSeconds
FROM dbo.UserSessions s
JOIN dbo.Users u ON u.UserId = s.UserId
JOIN dbo.UserRoles ur ON ur.UserId = u.UserId
JOIN dbo.Roles r ON r.RoleId = ur.RoleId
WHERE s.TokenHash = @hash AND s.RevokedAt IS NULL AND s.ExpiresAt > SYSUTCDATETIME() AND u.[Status] = 'ACTIVE'`);
  return r.recordset[0];
}

/** ต่ออายุแบบ idle (Remember Me ไม่ต่อ) ไม่เกิน maxHours นับจาก login */
export async function touchSession(q: Queryable, sessionId: string, policy: SessionPolicy): Promise<void> {
  await q
    .request()
    .input('id', sql.BigInt, sessionId)
    .input('idle', sql.Int, policy.idleMinutes)
    .input('maxH', sql.Int, policy.maxHours)
    .query(`
DECLARE @now datetime2(3) = SYSUTCDATETIME();
UPDATE dbo.UserSessions SET
  LastSeenAt = @now,
  ExpiresAt = CASE
    WHEN Remember = 1 THEN ExpiresAt
    WHEN DATEADD(MINUTE, @idle, @now) < DATEADD(HOUR, @maxH, CreatedAt) THEN DATEADD(MINUTE, @idle, @now)
    ELSE DATEADD(HOUR, @maxH, CreatedAt) END
WHERE SessionId = @id AND RevokedAt IS NULL;`);
}

export async function revokeSession(q: Queryable, sessionId: string, reason: RevokeReason): Promise<void> {
  await q
    .request()
    .input('id', sql.BigInt, sessionId)
    .input('reason', sql.VarChar(20), reason)
    .query(`UPDATE dbo.UserSessions SET RevokedAt = SYSUTCDATETIME(), RevokeReason = @reason WHERE SessionId = @id AND RevokedAt IS NULL`);
}

/** ยกเลิกทุก session ของผู้ใช้ (ยกเว้น exceptSessionId ถ้าระบุ) คืนจำนวนที่ยกเลิก */
export async function revokeUserSessions(q: Queryable, userId: string, reason: RevokeReason, exceptSessionId?: string): Promise<number> {
  const r = await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('reason', sql.VarChar(20), reason)
    .input('except', sql.BigInt, exceptSessionId ?? null)
    .query(`UPDATE dbo.UserSessions SET RevokedAt = SYSUTCDATETIME(), RevokeReason = @reason
            WHERE UserId = @userId AND RevokedAt IS NULL AND (@except IS NULL OR SessionId <> @except)`);
  return r.rowsAffected[0] ?? 0;
}
