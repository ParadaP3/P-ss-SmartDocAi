import type { AuditLog, Paginated } from '@/types';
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

export const notFound = (what: string, id: string) => new Error(`ไม่พบ${what}: ${id}`);
