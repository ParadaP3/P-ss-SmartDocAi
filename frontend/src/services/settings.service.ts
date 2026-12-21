import type { AppSettings } from '@/types';
import { mockStore } from '@/mocks/store';
import { pushAudit } from '@/mocks/workflow';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { assertAccess, delay } from './mock-utils';
import { loadSession } from './session';

/** ค่าที่แก้ไขผ่านหน้า Settings ได้ — ไม่รวม Secret (แก้ที่ Backend เท่านั้น) และ approvalEnabled (ใช้ setApprovalEnabled) */
export const EDITABLE_SETTINGS = {
  general: { companyName: 'Company Name', defaultLanguage: 'Default Language', timezone: 'Timezone' },
  sap: { serviceLayerUrl: 'SAP Service Layer URL', companyDatabase: 'Company Database', username: 'SAP Username' },
  ai: { provider: 'AI Provider', model: 'AI Model', confidenceThreshold: 'Confidence Threshold' },
  document: { maxFileSizeMb: 'Maximum File Size', allowedFileTypes: 'Allowed File Types', defaultWarehouse: 'Default Warehouse', defaultVatGroup: 'Default VAT Group' },
  approval: { approverRoles: 'Approver Roles' },
  retry: { maxRetryCount: 'Maximum Retry Count', retryIntervalSec: 'Retry Interval' },
  notification: { emailEnabled: 'Email Notification', notifyOnError: 'Notify on Error', notifyOnPendingApproval: 'Notify on Pending Approval' },
} satisfies { [S in keyof AppSettings]: Partial<Record<keyof AppSettings[S], string>> };

export type SettingsSection = keyof AppSettings;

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

  /** บันทึกค่าของแท็บเดียว เฉพาะ field ที่อนุญาต และบันทึก Audit Log ราย field */
  async updateSection(section: SettingsSection, values: Record<string, unknown>): Promise<void> {
    if (!USE_MOCK) return unwrap(http.put(`/settings/${section}`, values));
    await delay();
    const user = assertAccess('settings');
    mockStore.update((db) => {
      const target = db.settings[section] as Record<string, unknown>;
      Object.entries(EDITABLE_SETTINGS[section]).forEach(([key, fieldLabel]) => {
        const next = values[key];
        if (next === undefined || String(next) === String(target[key])) return;
        pushAudit(db, { username: user.username, action: 'SETTINGS', fieldName: fieldLabel, oldValue: String(target[key]), newValue: String(next), result: 'SUCCESS' });
        target[key] = next;
      });
    });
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
