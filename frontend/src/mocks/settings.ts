import type { AppSettings } from '@/types';

/** ค่าตั้งค่าจำลองทั้งหมด — ห้ามใส่ Credential จริง */
export const seedSettings: AppSettings = {
  general: { companyName: 'PASS Demo Company', defaultLanguage: 'th', timezone: 'Asia/Bangkok' },
  sap: {
    serviceLayerUrl: 'https://sap-mock.example.local:50000/b1s/v1',
    companyDatabase: 'SBO_DEMO',
    username: 'mock_user',
    passwordMasked: '••••••••',
  },
  ai: { provider: 'Mock AI Provider', model: 'mock-extractor-v1', confidenceThreshold: 85, apiKeyMasked: '••••••••••••' },
  document: { maxFileSizeMb: 20, allowedFileTypes: ['PDF', 'JPG', 'JPEG', 'PNG'], defaultWarehouse: 'WH01', defaultVatGroup: 'S07' },
  approval: { approvalEnabled: true, amountThreshold: 0, approverRoles: ['APPROVER', 'ADMIN'] },
  retry: { maxRetryCount: 3, retryIntervalSec: 300 },
  notification: { emailEnabled: false, notifyOnError: true, notifyOnPendingApproval: true },
};
