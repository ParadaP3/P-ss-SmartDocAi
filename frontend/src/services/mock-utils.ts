import type { AuditLog, AuthUser, Paginated } from '@/types';
import { canAccess, type PageKey } from '@/constants/routes';
import { mockStore } from '@/mocks/store';
import { genId } from '@/utils/id';
import { loadSession } from './session';

export const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms + Math.random() * 200));

export const currentUsername = () => loadSession()?.user.username ?? 'system';

export const paginate = <T>(items: T[], page = 1, pageSize = 10): Paginated<T> => ({
  items: items.slice((page - 1) * pageSize, page * pageSize),
  total: items.length,
  page,
  pageSize,
});

export const addAudit = (log: Omit<AuditLog, 'id' | 'timestamp' | 'username'> & { username?: string }) => {
  mockStore.update((db) => {
    db.auditLogs.unshift({
      id: genId('LOG'),
      timestamp: new Date().toISOString(),
      username: log.username ?? currentUsername(),
      ...log,
    });
  });
};

/** ตรวจสิทธิ์จำลองระดับหน้าจอ — Production ต้องตรวจที่ Backend */
export const assertAccess = (page: PageKey): AuthUser => {
  const user = loadSession()?.user;
  if (!user || !canAccess(user.role, page)) throw new Error('ไม่มีสิทธิ์ดำเนินการนี้');
  return user;
};

/** รหัสลำดับถัดไป เช่น nextId('CMAP', rows) = CMAP-011 */
export const nextId = (prefix: string, rows: { id: string }[], digits = 3) =>
  `${prefix}-${String(rows.reduce((m, r) => Math.max(m, Number(r.id.slice(prefix.length + 1)) || 0), 0) + 1).padStart(digits, '0')}`;

export const notFound = (what: string, id: string) => new Error(`ไม่พบ${what}: ${id}`);
