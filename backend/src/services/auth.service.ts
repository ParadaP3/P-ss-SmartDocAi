import type { Logger } from 'pino';
import type { Db } from '../config/db.js';
import type { Env } from '../config/env.js';
import { passwordPolicyError } from '../domain/password.js';
import type { Role } from '../domain/roles.js';
import { insertAudit } from '../repositories/audit.repository.js';
import {
  createSession,
  findActiveSession,
  revokeSession,
  revokeUserSessions,
  touchSession,
  type SessionPolicy,
} from '../repositories/session.repository.js';
import { findUserById, findUserByUsername, recordFailedLogin, recordSuccessfulLogin, setUserPassword } from '../repositories/user.repository.js';
import type { AuthContext } from '../types/express.js';
import { hashPassword, hashToken, newSessionToken, verifyAgainstDummy, verifyPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

/** ผู้ใช้ที่ส่งให้ Frontend (AuthUser ใน frontend/src/types/user.ts) */
export interface AuthUserDto {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: Role;
  mustChangePassword: boolean;
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

const INVALID_CREDENTIALS = 'Username หรือ Password ไม่ถูกต้อง';
const ACCOUNT_LOCKED = 'บัญชีถูกล็อกชั่วคราวเนื่องจากใส่รหัสผ่านผิดหลายครั้ง กรุณาลองใหม่ภายหลังหรือติดต่อผู้ดูแลระบบ';
/** ต่ออายุ session ไม่บ่อยกว่านี้ เพื่อไม่ให้ทุก request เขียน DB */
const TOUCH_AFTER_SECONDS = 60;

/** username ที่จะลง Audit Log ตอน login ไม่สำเร็จ (ค่าจากผู้ใช้ ต้องกรองก่อน) */
function auditableUsername(raw: string): string {
  const v = raw.trim().toLowerCase();
  return /^[a-z0-9._@-]{1,50}$/.test(v) ? v : '(invalid)';
}

export class AuthService {
  private readonly policy: SessionPolicy;

  constructor(
    private readonly db: Db,
    private readonly env: Pick<Env, 'SESSION_IDLE_MINUTES' | 'SESSION_MAX_HOURS' | 'LOGIN_MAX_ATTEMPTS' | 'LOGIN_LOCK_MINUTES'>,
    private readonly logger: Logger,
  ) {
    this.policy = { idleMinutes: env.SESSION_IDLE_MINUTES, maxHours: env.SESSION_MAX_HOURS };
  }

  async login(input: { username: string; password: string; remember: boolean }, meta: RequestMeta): Promise<{ token: string; user: AuthUserDto }> {
    const username = input.username.trim().toLowerCase();
    const audit = (result: 'SUCCESS' | 'FAILED', remark?: string, who = auditableUsername(username)) =>
      this.db.run((q) => insertAudit(q, { username: who, action: 'LOGIN', result, remark, requestId: meta.requestId, ipAddress: meta.ip }));

    const user = await this.db.run((q) => findUserByUsername(q, username));
    if (!user) {
      await verifyAgainstDummy(input.password);
      await audit('FAILED', 'ไม่พบผู้ใช้');
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
    }
    if (user.IsLocked) {
      await audit('FAILED', 'บัญชีถูกล็อกชั่วคราว', user.Username);
      throw new AppError(401, 'ACCOUNT_LOCKED', ACCOUNT_LOCKED);
    }
    if (user.AuthProvider !== 'LOCAL' || !user.PasswordHash) {
      await verifyAgainstDummy(input.password);
      await audit('FAILED', user.AuthProvider !== 'LOCAL' ? 'บัญชี AD ยังไม่รองรับ' : 'ยังไม่ได้ตั้งรหัสผ่าน', user.Username);
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
    }
    if (!(await verifyPassword(user.PasswordHash, input.password))) {
      const locked = await this.db.run((q) => recordFailedLogin(q, user.UserId, this.env.LOGIN_MAX_ATTEMPTS, this.env.LOGIN_LOCK_MINUTES));
      await audit('FAILED', locked ? 'รหัสผ่านไม่ถูกต้อง (ล็อกบัญชีชั่วคราว)' : 'รหัสผ่านไม่ถูกต้อง', user.Username);
      throw locked ? new AppError(401, 'ACCOUNT_LOCKED', ACCOUNT_LOCKED) : new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
    }
    // ตรวจสถานะหลังรหัสผ่านถูกเท่านั้น เพื่อไม่ให้คนเดารู้ว่าบัญชีมีอยู่
    if (user.Status !== 'ACTIVE') {
      await audit('FAILED', 'บัญชีถูกระงับ', user.Username);
      throw new AppError(401, 'ACCOUNT_INACTIVE', 'บัญชีผู้ใช้นี้ถูกระงับการใช้งาน');
    }
    const role = user.RoleCode;
    if (!role) {
      await audit('FAILED', 'ยังไม่ได้กำหนด Role', user.Username);
      throw new AppError(401, 'NO_ROLE', 'บัญชีนี้ยังไม่ได้กำหนด Role กรุณาติดต่อผู้ดูแลระบบ');
    }

    const { token, hash } = newSessionToken();
    await this.db.transaction(async (q) => {
      await recordSuccessfulLogin(q, user.UserId);
      await createSession(q, { tokenHash: hash, userId: user.UserId, remember: input.remember, ip: meta.ip, userAgent: meta.userAgent }, this.policy);
      await insertAudit(q, {
        username: user.Username,
        action: 'LOGIN',
        result: 'SUCCESS',
        remark: input.remember ? 'Remember Me' : null,
        requestId: meta.requestId,
        ipAddress: meta.ip,
      });
    });

    return {
      token,
      user: { id: user.UserNo, username: user.Username, fullName: user.FullName, email: user.Email, role, mustChangePassword: user.MustChangePassword },
    };
  }

  /** ตรวจ token คืน AuthContext หรือ undefined ถ้าใช้ไม่ได้ */
  async authenticate(token: string): Promise<AuthContext | undefined> {
    const row = await this.db.run((q) => findActiveSession(q, hashToken(token)));
    if (!row) return undefined;
    if (row.IdleSeconds >= TOUCH_AFTER_SECONDS) {
      await this.db.run((q) => touchSession(q, row.SessionId, this.policy));
    }
    return {
      sessionId: row.SessionId,
      userId: row.UserId,
      userNo: row.UserNo,
      username: row.Username,
      fullName: row.FullName,
      email: row.Email,
      role: row.RoleCode,
      mustChangePassword: row.MustChangePassword,
    };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.db.transaction(async (q) => {
      await revokeSession(q, auth.sessionId, 'LOGOUT');
      await insertAudit(q, { username: auth.username, action: 'LOGOUT', result: 'SUCCESS', requestId: meta.requestId, ipAddress: meta.ip });
    });
  }

  me(auth: AuthContext): AuthUserDto {
    return {
      id: auth.userNo,
      username: auth.username,
      fullName: auth.fullName,
      email: auth.email,
      role: auth.role,
      mustChangePassword: auth.mustChangePassword,
    };
  }

  /** เปลี่ยนรหัสผ่านตัวเอง: ยกเลิก session อื่นทั้งหมด เหลือ session ปัจจุบัน */
  async changePassword(auth: AuthContext, input: { currentPassword: string; newPassword: string }, meta: RequestMeta): Promise<void> {
    const user = await this.db.run((q) => findUserById(q, auth.userId));
    if (!user?.PasswordHash || !(await verifyPassword(user.PasswordHash, input.currentPassword))) {
      await this.db.run((q) =>
        insertAudit(q, { username: auth.username, action: 'USER', fieldName: `${auth.username} password`, result: 'FAILED', remark: 'รหัสผ่านปัจจุบันไม่ถูกต้อง', requestId: meta.requestId, ipAddress: meta.ip }),
      );
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
    }
    const policyError = passwordPolicyError(input.newPassword, auth.username);
    if (policyError) throw new AppError(400, 'WEAK_PASSWORD', policyError);
    if (input.newPassword === input.currentPassword) throw new AppError(400, 'SAME_PASSWORD', 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');

    const hash = await hashPassword(input.newPassword);
    const revoked = await this.db.transaction(async (q) => {
      await setUserPassword(q, auth.userId, hash, false, auth.username);
      const n = await revokeUserSessions(q, auth.userId, 'PASSWORD_CHANGED', auth.sessionId);
      await insertAudit(q, {
        username: auth.username,
        action: 'USER',
        fieldName: `${auth.username} password`,
        newValue: 'เปลี่ยนรหัสผ่าน',
        result: 'SUCCESS',
        remark: n > 0 ? `ยกเลิก session อื่น ${n} รายการ` : null,
        requestId: meta.requestId,
        ipAddress: meta.ip,
      });
      return n;
    });
    this.logger.info({ user: auth.username, revoked }, 'เปลี่ยนรหัสผ่านแล้ว');
  }
}
