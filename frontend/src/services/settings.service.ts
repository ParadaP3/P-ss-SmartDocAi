import type { AppSettings } from '@/types';
import { mockStore } from '@/mocks/store';
import { pushAudit } from '@/mocks/workflow';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';
import { loadSession } from './session';

const label = (enabled: boolean) => (enabled ? 'เปิด' : 'ปิด');

export const settingsService = {
  async get(): Promise<AppSettings> {
    if (!USE_MOCK) return unwrap(http.get('/settings'));
    await delay();
    return mockStore.get().settings;
  },

  /** เฉพาะค่า Approval — ไม่หน่วงเวลา เพราะใช้แสดงผลในทุกหน้า */
  async getApproval(): Promise<AppSettings['approval']> {
    if (!USE_MOCK) return (await unwrap<AppSettings>(http.get('/settings'))).approval;
    return mockStore.get().settings.approval;
  },

  /** เปิด/ปิดขั้นตอน Approval — เฉพาะ Admin ต้องระบุเหตุผล และบันทึก Audit Log */
  async setApprovalEnabled(enabled: boolean, reason: string): Promise<void> {
    if (!USE_MOCK) return unwrap(http.put('/settings/approval-enabled', { enabled, reason }));
    await delay();
    const user = loadSession()?.user;
    if (user?.role !== 'ADMIN') throw new Error('เฉพาะ Admin เท่านั้นที่เปิด/ปิด Approval ได้');
    if (!reason.trim()) throw new Error('กรุณาระบุเหตุผล');
    mockStore.update((db) => {
      const a = db.settings.approval;
      if (a.approvalEnabled === enabled) return;
      pushAudit(db, {
        username: user.username,
        action: 'SETTINGS',
        fieldName: 'approvalEnabled',
        oldValue: label(a.approvalEnabled),
        newValue: label(enabled),
        result: 'SUCCESS',
        remark: reason.trim(),
      });
      a.approvalEnabled = enabled;
      a.approvalChangedBy = user.username;
      a.approvalChangedAt = new Date().toISOString();
    });
  },
};
