import type { AuthUser, LoginRequest, LoginResponse } from '@/types';
import { mockStore } from '@/mocks/store';
import { MOCK_PASSWORD } from '@/mocks/users';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, delay } from './mock-utils';
import { clearSession, loadSession, saveSession } from './session';

/**
 * Mock Authentication — สำหรับทดลอง Role เท่านั้น ไม่ใช่ Production Authentication
 * Production ต้องตรวจสอบ Authentication/Authorization ที่ Backend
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
};
