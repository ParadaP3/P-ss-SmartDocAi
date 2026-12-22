import type { AuthUser, ChangePasswordRequest, LoginRequest, LoginResponse } from '@/types';
import { mockStore } from '@/mocks/store';
import { MOCK_PASSWORD } from '@/mocks/users';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, delay } from './mock-utils';
import { clearSession, loadSession, saveSession, updateSessionUser } from './session';

/**
 * Mock: ทดลอง Role เท่านั้น ไม่ใช่ระบบยืนยันตัวตนจริง
 * Backend (VITE_USE_MOCK_DATA=false): session ใน DB ตรวจสิทธิ์ที่ Backend ทุก request
 */
export const authService = {
  async login(req: LoginRequest): Promise<AuthUser> {
    let res: LoginResponse;
    if (USE_MOCK) {
      await delay(500);
      const user = mockStore.get().users.find((u) => u.username.toLowerCase() === req.username.trim().toLowerCase());
      if (!user || req.password !== MOCK_PASSWORD) throw new Error('Username หรือ Password ไม่ถูกต้อง');
      if (user.status !== 'ACTIVE') throw new Error('บัญชีผู้ใช้นี้ถูกระงับการใช้งาน');
      mockStore.update((db) => {
        const u = db.users.find((x) => x.id === user.id);
        if (u) u.lastLogin = new Date().toISOString();
      });
      res = {
        token: `mock-token-${user.id}-${Date.now()}`,
        user: { id: user.id, username: user.username, fullName: user.fullName, email: user.email, role: user.role },
      };
    } else {
      res = await unwrap<LoginResponse>(http.post('/auth/login', req));
    }
    saveSession(res, req.remember);
    if (USE_MOCK) addAudit({ action: 'LOGIN', result: 'SUCCESS', username: res.user.username });
    return res.user;
  },

  async logout(): Promise<void> {
    const s = loadSession();
    if (USE_MOCK) {
      if (s) addAudit({ action: 'LOGOUT', result: 'SUCCESS', username: s.user.username });
    } else {
      await http.post('/auth/logout').catch(() => undefined);
    }
    clearSession();
  },

  getCurrentUser(): AuthUser | null {
    return loadSession()?.user ?? null;
  },

  /** ดึงข้อมูลผู้ใช้ล่าสุดจาก Backend (role อาจถูกเปลี่ยน) mock คืนค่าใน session */
  async me(): Promise<AuthUser | null> {
    if (USE_MOCK) return loadSession()?.user ?? null;
    const user = await unwrap<AuthUser>(http.get('/auth/me'));
    updateSessionUser(user);
    return user;
  },

  /** เปลี่ยนรหัสผ่านตัวเอง (Backend เท่านั้น) */
  async changePassword(req: ChangePasswordRequest): Promise<AuthUser | null> {
    if (USE_MOCK) throw new Error('ระบบจำลองไม่มีการเปลี่ยนรหัสผ่าน');
    await unwrap(http.post('/auth/change-password', req));
    return this.me();
  },
};
