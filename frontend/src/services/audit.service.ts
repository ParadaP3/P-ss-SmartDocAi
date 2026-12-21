import dayjs from 'dayjs';
import type { AuditLog, AuditQuery, Paginated } from '@/types';
import { AUDIT_ACTION_LABEL } from '@/constants/audit';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay, paginate } from './mock-utils';

export const auditService = {
  async list(q: AuditQuery = {}): Promise<Paginated<AuditLog>> {
    if (!USE_MOCK) return unwrap(http.get('/audit-logs', { params: q }));
    await delay();
    let rows = mockStore.get().auditLogs;
    if (q.action) rows = rows.filter((l) => l.action === q.action);
    if (q.username) rows = rows.filter((l) => l.username === q.username);
    if (q.result) rows = rows.filter((l) => l.result === q.result);
    if (q.documentId) rows = rows.filter((l) => l.documentId === q.documentId);
    if (q.from) rows = rows.filter((l) => !dayjs(l.timestamp).isBefore(dayjs(q.from), 'day'));
    if (q.to) rows = rows.filter((l) => !dayjs(l.timestamp).isAfter(dayjs(q.to), 'day'));
    if (q.search) {
      const s = q.search.toLowerCase();
      rows = rows.filter((l) => [l.username, l.action, AUDIT_ACTION_LABEL[l.action], l.documentId, l.fieldName, l.oldValue, l.newValue, l.remark].some((v) => v?.toLowerCase().includes(s)));
    }
    return paginate(rows, q.page, q.pageSize ?? 1000);
  },
};
