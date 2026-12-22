import sql from 'mssql';
import type { Queryable } from '../config/db.js';
import { ROLE_ID, type Role } from '../domain/roles.js';

export interface UserRow {
  UserId: string;
  UserNo: string;
  Username: string;
  FullName: string;
  Email: string;
  Department: string;
  PasswordHash: string | null;
  AuthProvider: 'LOCAL' | 'AD';
  MustChangePassword: boolean;
  Status: 'ACTIVE' | 'INACTIVE';
  IsLocked: boolean;
  LastLoginAt: Date | null;
  RoleCode: Role | null;
}

const SELECT_USER = `
SELECT u.UserId, u.UserNo, u.Username, u.FullName, u.Email, u.Department, u.PasswordHash, u.AuthProvider,
       u.MustChangePassword, u.[Status], u.LastLoginAt, r.RoleCode,
       CAST(CASE WHEN u.LockedUntil > SYSUTCDATETIME() THEN 1 ELSE 0 END AS bit) AS IsLocked
FROM dbo.Users u
LEFT JOIN dbo.UserRoles ur ON ur.UserId = u.UserId
LEFT JOIN dbo.Roles r ON r.RoleId = ur.RoleId`;

export async function findUserByUsername(q: Queryable, username: string): Promise<UserRow | undefined> {
  const r = await q.request().input('username', sql.VarChar(50), username).query<UserRow>(`${SELECT_USER} WHERE u.Username = @username`);
  return r.recordset[0];
}

export async function findUserByNo(q: Queryable, userNo: string, forUpdate = false): Promise<UserRow | undefined> {
  const hint = forUpdate ? ' WITH (UPDLOCK, ROWLOCK)' : '';
  const r = await q
    .request()
    .input('userNo', sql.VarChar(20), userNo)
    .query<UserRow>(`${SELECT_USER.replace('FROM dbo.Users u', `FROM dbo.Users u${hint}`)} WHERE u.UserNo = @userNo`);
  return r.recordset[0];
}

export async function findUserById(q: Queryable, userId: string): Promise<UserRow | undefined> {
  const r = await q.request().input('userId', sql.BigInt, userId).query<UserRow>(`${SELECT_USER} WHERE u.UserId = @userId`);
  return r.recordset[0];
}

export async function listUsers(q: Queryable): Promise<UserRow[]> {
  const r = await q.request().query<UserRow>(`${SELECT_USER} ORDER BY u.UserNo`);
  return r.recordset;
}

export interface NewUser {
  userNo: string;
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: Role;
  passwordHash: string | null;
  mustChangePassword: boolean;
  actor: string;
}

export async function insertUser(q: Queryable, u: NewUser): Promise<string> {
  const r = await q
    .request()
    .input('userNo', sql.VarChar(20), u.userNo)
    .input('username', sql.VarChar(50), u.username)
    .input('fullName', sql.NVarChar(200), u.fullName)
    .input('email', sql.NVarChar(200), u.email)
    .input('department', sql.NVarChar(100), u.department)
    .input('passwordHash', sql.VarChar(255), u.passwordHash)
    .input('mustChange', sql.Bit, u.mustChangePassword)
    .input('actor', sql.VarChar(50), u.actor)
    .input('roleId', sql.TinyInt, ROLE_ID[u.role])
    .query<{ UserId: string }>(`
DECLARE @ids TABLE (UserId bigint);
BEGIN TRY
INSERT INTO dbo.Users (UserNo, Username, FullName, Email, Department, PasswordHash, MustChangePassword, CreatedBy, UpdatedBy)
OUTPUT inserted.UserId INTO @ids
VALUES (@userNo, @username, @fullName, @email, @department, @passwordHash, @mustChange, @actor, @actor);
INSERT INTO dbo.UserRoles (UserId, RoleId, AssignedBy) SELECT UserId, @roleId, @actor FROM @ids;
END TRY
BEGIN CATCH
  THROW;
END CATCH;
SELECT UserId FROM @ids;`);
  const id = r.recordset[0]?.UserId;
  if (!id) throw new Error('เพิ่มผู้ใช้ไม่สำเร็จ');
  return id;
}

export async function updateUserProfile(
  q: Queryable,
  userId: string,
  p: { fullName: string; email: string; department: string; actor: string },
): Promise<void> {
  await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('fullName', sql.NVarChar(200), p.fullName)
    .input('email', sql.NVarChar(200), p.email)
    .input('department', sql.NVarChar(100), p.department)
    .input('actor', sql.VarChar(50), p.actor)
    .query(`UPDATE dbo.Users SET FullName = @fullName, Email = @email, Department = @department,
            UpdatedBy = @actor, UpdatedAt = SYSUTCDATETIME() WHERE UserId = @userId`);
}

export async function setUserRole(q: Queryable, userId: string, role: Role, actor: string): Promise<void> {
  await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('roleId', sql.TinyInt, ROLE_ID[role])
    .input('actor', sql.VarChar(50), actor)
    .query(`
BEGIN TRY
  DELETE FROM dbo.UserRoles WHERE UserId = @userId;
  INSERT INTO dbo.UserRoles (UserId, RoleId, AssignedBy) VALUES (@userId, @roleId, @actor);
  UPDATE dbo.Users SET UpdatedBy = @actor, UpdatedAt = SYSUTCDATETIME() WHERE UserId = @userId;
END TRY
BEGIN CATCH
  THROW;
END CATCH;`);
}

export async function setUserStatus(q: Queryable, userId: string, status: 'ACTIVE' | 'INACTIVE', actor: string): Promise<void> {
  await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('status', sql.VarChar(10), status)
    .input('actor', sql.VarChar(50), actor)
    .query(`UPDATE dbo.Users SET [Status] = @status, UpdatedBy = @actor, UpdatedAt = SYSUTCDATETIME() WHERE UserId = @userId`);
}

/** ตั้งรหัสผ่านใหม่ และปลดล็อกบัญชี */
export async function setUserPassword(q: Queryable, userId: string, passwordHash: string, mustChange: boolean, actor: string): Promise<void> {
  await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('hash', sql.VarChar(255), passwordHash)
    .input('mustChange', sql.Bit, mustChange)
    .input('actor', sql.VarChar(50), actor)
    .query(`UPDATE dbo.Users SET PasswordHash = @hash, MustChangePassword = @mustChange, FailedLoginCount = 0, LockedUntil = NULL,
            UpdatedBy = @actor, UpdatedAt = SYSUTCDATETIME() WHERE UserId = @userId`);
}

/** บันทึกการใส่รหัสผิด คืน true ถ้าครั้งนี้ทำให้บัญชีถูกล็อก (ล็อกแล้วนับใหม่จาก 0) */
export async function recordFailedLogin(q: Queryable, userId: string, maxAttempts: number, lockMinutes: number): Promise<boolean> {
  const r = await q
    .request()
    .input('userId', sql.BigInt, userId)
    .input('max', sql.Int, maxAttempts)
    .input('lock', sql.Int, lockMinutes)
    .query<{ Locked: boolean }>(`
UPDATE dbo.Users SET
  LockedUntil = CASE WHEN FailedLoginCount + 1 >= @max THEN DATEADD(MINUTE, @lock, SYSUTCDATETIME()) ELSE LockedUntil END,
  FailedLoginCount = CASE WHEN FailedLoginCount + 1 >= @max THEN 0 ELSE FailedLoginCount + 1 END
OUTPUT CAST(CASE WHEN inserted.LockedUntil > SYSUTCDATETIME() THEN 1 ELSE 0 END AS bit) AS Locked
WHERE UserId = @userId;`);
  return r.recordset[0]?.Locked ?? false;
}

export async function recordSuccessfulLogin(q: Queryable, userId: string): Promise<void> {
  await q
    .request()
    .input('userId', sql.BigInt, userId)
    .query(`UPDATE dbo.Users SET FailedLoginCount = 0, LockedUntil = NULL, LastLoginAt = SYSUTCDATETIME() WHERE UserId = @userId`);
}

/** จำนวน Admin ที่ใช้งานได้ (อ่านค่าล่าสุดแบบมี lock ไม่ใช้ snapshot) */
export async function countActiveAdmins(q: Queryable): Promise<number> {
  const r = await q.request().input('roleId', sql.TinyInt, ROLE_ID.ADMIN).query<{ n: number }>(`
SELECT COUNT(*) AS n
FROM dbo.Users u WITH (UPDLOCK, HOLDLOCK)
JOIN dbo.UserRoles ur WITH (UPDLOCK, HOLDLOCK) ON ur.UserId = u.UserId
WHERE ur.RoleId = @roleId AND u.[Status] = 'ACTIVE'`);
  return r.recordset[0]?.n ?? 0;
}

/**
 * lock กลางของการแก้ role/สถานะผู้ใช้ ให้ทำทีละรายการ
 * กันกรณีสอง Admin ปิดบัญชีกันพร้อมกันจนไม่เหลือ Admin (ต้องเรียกใน transaction)
 */
export async function lockUserAdministration(q: Queryable): Promise<void> {
  await q.request().query(`
DECLARE @rc int;
EXEC @rc = sp_getapplock @Resource = 'PASS:user-administration', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
IF @rc < 0 THROW 51001, N'ระบบกำลังแก้ไขข้อมูลผู้ใช้อื่นอยู่ กรุณาลองใหม่', 1;`);
}
