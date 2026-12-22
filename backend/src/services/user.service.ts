import type { Db, Queryable } from '../config/db.js';
import { isUniqueViolation } from '../config/db.js';
import { generateTemporaryPassword } from '../domain/password.js';
import type { Role } from '../domain/roles.js';
import { insertAudit } from '../repositories/audit.repository.js';
import { nextUserNo } from '../repositories/counter.repository.js';
import { revokeUserSessions } from '../repositories/session.repository.js';
import {
  countActiveAdmins,
  findUserByNo,
  insertUser,
  listUsers,
  lockUserAdministration,
  setUserPassword,
  setUserRole,
  setUserStatus,
  updateUserProfile,
  type UserRow,
} from '../repositories/user.repository.js';
import type { AuthContext } from '../types/express.js';
import { hashPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import type { RequestMeta } from './auth.service.js';

/** User ใน frontend/src/types/user.ts */
export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: Role;
  status: 'ACTIVE' | 'INACTIVE';
  lastLogin?: string;
}

export interface UserInput {
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: Role;
}

function toDto(u: UserRow): UserDto {
  return {
    id: u.UserNo,
    username: u.Username,
    fullName: u.FullName,
    email: u.Email,
    department: u.Department,
    // ผู้ใช้ทุกคนต้องมี role (สร้างผ่าน API เท่านั้น) ถ้าไม่มีแสดงเป็น SALES ซึ่งสิทธิ์น้อยที่สุด
    role: u.RoleCode ?? 'SALES',
    status: u.Status,
    ...(u.LastLoginAt ? { lastLogin: u.LastLoginAt.toISOString() } : {}),
  };
}

const LAST_ADMIN = 'ต้องมี Admin ที่ใช้งานได้อย่างน้อย 1 คน';

export class UserService {
  constructor(private readonly db: Db) {}

  async list(): Promise<UserDto[]> {
    return (await this.db.run(listUsers)).map(toDto);
  }

  /** ผู้ใช้ใหม่ยังไม่มีรหัสผ่าน Admin ต้องกด Reset Password เพื่อออกรหัสชั่วคราวให้ */
  async create(actor: AuthContext, input: UserInput, meta: RequestMeta): Promise<void> {
    try {
      await this.db.transaction(async (q) => {
        const userNo = await nextUserNo(q);
        await insertUser(q, { ...input, userNo, passwordHash: null, mustChangePassword: true, actor: actor.username });
        await this.audit(q, actor, meta, { fieldName: input.username, newValue: `เพิ่มผู้ใช้ (${input.role})` });
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.conflict(`Username "${input.username}" มีอยู่แล้ว`, 'USERNAME_TAKEN');
      throw err;
    }
  }

  async update(actor: AuthContext, userNo: string, input: UserInput, meta: RequestMeta): Promise<void> {
    await this.db.transaction(async (q) => {
      await lockUserAdministration(q);
      const user = await this.mustFind(q, userNo);
      if (input.username !== user.Username) throw AppError.badRequest('เปลี่ยน Username ไม่ได้', 'USERNAME_IMMUTABLE');
      const roleChanged = input.role !== user.RoleCode;
      if (roleChanged && user.UserId === actor.userId) throw AppError.conflict('เปลี่ยน Role ของตัวเองไม่ได้', 'SELF_ROLE_CHANGE');

      const changes = (
        [
          ['fullName', user.FullName, input.fullName],
          ['email', user.Email, input.email],
          ['department', user.Department, input.department],
        ] as const
      ).filter(([, before, after]) => before !== after);

      if (changes.length > 0) {
        await updateUserProfile(q, user.UserId, { fullName: input.fullName, email: input.email, department: input.department, actor: actor.username });
        for (const [field, before, after] of changes) {
          await this.audit(q, actor, meta, { fieldName: `${user.Username} ${field}`, oldValue: before, newValue: after });
        }
      }
      if (roleChanged) {
        await setUserRole(q, user.UserId, input.role, actor.username);
        if ((await countActiveAdmins(q)) < 1) throw AppError.conflict(LAST_ADMIN, 'LAST_ADMIN');
        const revoked = await revokeUserSessions(q, user.UserId, 'ROLE_CHANGED');
        await this.audit(q, actor, meta, {
          fieldName: `${user.Username} role`,
          oldValue: user.RoleCode,
          newValue: input.role,
          remark: revoked > 0 ? `ยกเลิก session ${revoked} รายการ` : null,
        });
      }
    });
  }

  async setActive(actor: AuthContext, userNo: string, active: boolean, meta: RequestMeta): Promise<void> {
    await this.db.transaction(async (q) => {
      await lockUserAdministration(q);
      const user = await this.mustFind(q, userNo);
      if (user.UserId === actor.userId) throw AppError.conflict('ปิดใช้งานบัญชีของตัวเองไม่ได้', 'SELF_STATUS_CHANGE');
      const status = active ? 'ACTIVE' : 'INACTIVE';
      if (user.Status === status) return;
      await setUserStatus(q, user.UserId, status, actor.username);
      if ((await countActiveAdmins(q)) < 1) throw AppError.conflict(LAST_ADMIN, 'LAST_ADMIN');
      const revoked = active ? 0 : await revokeUserSessions(q, user.UserId, 'USER_INACTIVE');
      await this.audit(q, actor, meta, {
        fieldName: `${user.Username} status`,
        oldValue: user.Status,
        newValue: status,
        remark: revoked > 0 ? `ยกเลิก session ${revoked} รายการ` : null,
      });
    });
  }

  /** ออกรหัสผ่านชั่วคราว (แสดงครั้งเดียว ไม่ลง log) ผู้ใช้ต้องเปลี่ยนเมื่อ login ครั้งถัดไป */
  async resetPassword(actor: AuthContext, userNo: string, meta: RequestMeta): Promise<{ temporaryPassword: string }> {
    const temporaryPassword = generateTemporaryPassword();
    const hash = await hashPassword(temporaryPassword);
    await this.db.transaction(async (q) => {
      const user = await this.mustFind(q, userNo);
      if (user.UserId === actor.userId) throw AppError.conflict('รีเซ็ตรหัสผ่านของตัวเองไม่ได้ ให้ใช้เมนูเปลี่ยนรหัสผ่าน', 'SELF_PASSWORD_RESET');
      if (user.AuthProvider !== 'LOCAL') throw AppError.conflict('บัญชีนี้ใช้ Active Directory รีเซ็ตรหัสผ่านที่นี่ไม่ได้', 'NOT_LOCAL_ACCOUNT');
      await setUserPassword(q, user.UserId, hash, true, actor.username);
      const revoked = await revokeUserSessions(q, user.UserId, 'PASSWORD_RESET');
      await this.audit(q, actor, meta, {
        fieldName: `${user.Username} password`,
        newValue: 'รีเซ็ตรหัสผ่าน (รหัสชั่วคราว)',
        remark: revoked > 0 ? `ยกเลิก session ${revoked} รายการ` : null,
      });
    });
    return { temporaryPassword };
  }

  private async mustFind(q: Queryable, userNo: string): Promise<UserRow> {
    const user = await findUserByNo(q, userNo, true);
    if (!user) throw AppError.notFound('ไม่พบผู้ใช้', 'USER_NOT_FOUND');
    return user;
  }

  private audit(
    q: Queryable,
    actor: AuthContext,
    meta: RequestMeta,
    e: { fieldName: string; oldValue?: string | null; newValue?: string | null; remark?: string | null },
  ) {
    return insertAudit(q, { username: actor.username, action: 'USER', result: 'SUCCESS', requestId: meta.requestId, ipAddress: meta.ip, ...e });
  }
}
