import type { AuthUser } from '@/types';

const KEY = 'pass-session';

interface StoredSession {
  token: string;
  user: AuthUser;
}

const read = (): StoredSession | null => {
  const raw = localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
};

/** เก็บเฉพาะ session token และข้อมูลผู้ใช้ — ไม่เก็บรหัสผ่าน */
export const saveSession = (s: StoredSession, remember: boolean) => {
  clearSession();
  (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(s));
};

export const loadSession = read;

export const clearSession = () => {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
};

export const getSessionToken = () => read()?.token;

/** อัปเดตข้อมูลผู้ใช้ใน session เดิม (เก็บที่เดิม: localStorage หรือ sessionStorage) */
export const updateSessionUser = (user: AuthUser) => {
  const current = read();
  if (!current) return;
  const store = localStorage.getItem(KEY) ? localStorage : sessionStorage;
  store.setItem(KEY, JSON.stringify({ ...current, user }));
};
