export interface AppSettings {
  general: {
    companyName: string;
    defaultLanguage: 'th' | 'en';
    timezone: string;
  };
  sap: {
    serviceLayerUrl: string;
    companyDatabase: string;
    username: string;
    /** แสดงแบบ Masked เท่านั้น — ไม่เก็บค่าจริงใน Frontend */
    passwordMasked: string;
  };
  ai: {
    provider: string;
    model: string;
    confidenceThreshold: number;
    apiKeyMasked: string;
  };
  document: {
    maxFileSizeMb: number;
    allowedFileTypes: string[];
    defaultWarehouse: string;
    defaultVatGroup: string;
  };
  approval: {
    /** เปิด/ปิดขั้นตอน Approval — ค่าเดียวที่ทุกหน้าใช้ร่วมกัน */
    approvalEnabled: boolean;
    approvalChangedBy?: string;
    approvalChangedAt?: string;
    amountThreshold: number;
    approverRoles: string[];
  };
  retry: {
    maxRetryCount: number;
    retryIntervalSec: number;
  };
  notification: {
    emailEnabled: boolean;
    notifyOnError: boolean;
    notifyOnPendingApproval: boolean;
  };
}
