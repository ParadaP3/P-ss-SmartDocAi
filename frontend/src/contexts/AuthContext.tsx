import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser, ChangePasswordRequest, LoginRequest } from '@/types';
import { authService } from '@/services/auth.service';
import { USE_MOCK } from '@/services/config';
import { SESSION_EXPIRED_EVENT } from '@/services/http';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** ข้อความที่หน้า Login แสดง เช่น session หมดอายุ */
  notice: string | null;
  clearNotice: () => void;
  login: (req: LoginRequest) => Promise<AuthUser>;
  logout: () => Promise<void>;
  changePassword: (req: ChangePasswordRequest) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(() => authService.getCurrentUser());
  const [notice, setNotice] = useState<string | null>(null);

  // Backend ตอบ 401 (session หมดอายุ/ถูกยกเลิก) → กลับหน้า Login
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setNotice('Session หมดอายุหรือถูกยกเลิก กรุณาเข้าสู่ระบบใหม่');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // เปิดเว็บใหม่: ตรวจกับ Backend ว่า session ยังใช้ได้และ role ล่าสุด
  useEffect(() => {
    if (USE_MOCK || !authService.getCurrentUser()) return;
    authService
      .me()
      .then((u) => u && setUser(u))
      .catch(() => undefined); // 401 จัดการผ่าน SESSION_EXPIRED_EVENT แล้ว
  }, []);

  const login = useCallback(async (req: LoginRequest) => {
    const u = await authService.login(req);
    setNotice(null);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  const changePassword = useCallback(async (req: ChangePasswordRequest) => {
    const u = await authService.changePassword(req);
    if (u) setUser(u);
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({ user, isAuthenticated: !!user, notice, clearNotice, login, logout, changePassword }),
    [user, notice, clearNotice, login, logout, changePassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
