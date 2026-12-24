import type { Db } from '../config/db.js';
import { hasPermission } from '../domain/permissions.js';
import type { Role } from '../domain/roles.js';
import { MAX_UPLOAD_BYTES, SUPPORTED_FILE_TYPES, type UploadPolicy } from '../domain/uploadPolicy.js';
import { listSettings } from '../repositories/settings.repository.js';

/** AppSettings ใน frontend/src/types/settings.ts */
export interface AppSettingsDto {
  general: { companyName: string; defaultLanguage: 'th' | 'en'; timezone: string };
  sap: { serviceLayerUrl: string; companyDatabase: string; username: string; passwordMasked: string };
  ai: { provider: string; model: string; confidenceThreshold: number; apiKeyMasked: string };
  document: { maxFileSizeMb: number; allowedFileTypes: string[]; defaultWarehouse: string; defaultVatGroup: string };
  approval: { approvalEnabled: boolean; approvalChangedBy?: string; approvalChangedAt?: string; amountThreshold: number; approverRoles: string[] };
  retry: { maxRetryCount: number; retryIntervalSec: number };
  notification: { emailEnabled: boolean; notifyOnError: boolean; notifyOnPendingApproval: boolean };
}

/** ค่าเริ่มต้นเมื่อไม่มีแถวใน SystemSettings (ตรงกับ database/seeds/002_system_settings.sql) */
const DEFAULTS = {
  'general.companyName': 'PASS',
  'general.defaultLanguage': 'th',
  'general.timezone': 'Asia/Bangkok',
  'document.maxFileSizeMb': 20,
  'document.allowedFileTypes': ['PDF', 'JPG', 'JPEG', 'PNG'],
  'document.defaultWarehouse': '',
  'document.defaultVatGroup': '',
  'approval.approvalEnabled': true,
  'approval.amountThreshold': 0,
  'retry.maxRetryCount': 3,
  'retry.retryIntervalSec': 300,
  'notification.emailEnabled': false,
  'notification.notifyOnError': true,
  'notification.notifyOnPendingApproval': true,
} as const;

/** เกณฑ์ความมั่นใจของ AI ยังไม่มีใน DB (ค่า ai.* อยู่ใน .env ตาม Q-5) จะย้ายไปตั้งค่าได้ใน BE-6 */
const AI_CONFIDENCE_THRESHOLD = 85;

type Values = Map<string, unknown>;

function pick<T>(values: Values, key: keyof typeof DEFAULTS, guard: (v: unknown) => v is T): T {
  const v = values.get(key);
  return guard(v) ? v : (DEFAULTS[key] as T);
}
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

export class SettingsService {
  constructor(private readonly db: Db) {}

  /**
   * กติกาอัปโหลดจาก Settings (document.*) ใช้ตรวจฝั่ง Server ทุกครั้ง
   * ค่าใน Settings เข้มกว่าเพดานของระบบได้ แต่หลวมกว่าไม่ได้ (20 MB และ PDF/JPG/JPEG/PNG)
   */
  async uploadPolicy(): Promise<UploadPolicy> {
    const rows = await this.db.run(listSettings);
    const values: Values = new Map();
    for (const r of rows) {
      if (!r.SettingKey.startsWith('document.')) continue;
      try {
        values.set(r.SettingKey, JSON.parse(r.SettingValue));
      } catch {
        // ใช้ค่าเริ่มต้น
      }
    }
    const mb = pick(values, 'document.maxFileSizeMb', isNumber);
    const types = pick(values, 'document.allowedFileTypes', isStringArray).map((t) => t.toUpperCase());
    const allowedTypes = SUPPORTED_FILE_TYPES.filter((t) => types.includes(t));
    return {
      maxBytes: mb > 0 ? Math.min(Math.floor(mb * 1024 * 1024), MAX_UPLOAD_BYTES) : MAX_UPLOAD_BYTES,
      allowedTypes: allowedTypes.length > 0 ? allowedTypes : SUPPORTED_FILE_TYPES,
    };
  }

  /** จำนวน retry สูงสุดของงานประมวลผล (retry.maxRetryCount) */
  async maxRetryCount(): Promise<number> {
    return (await this.retryPolicy()).maxRetryCount;
  }

  /**
   * ค่า Retry Policy ที่ worker ใช้ (อ่านใหม่ทุกงาน Admin แก้แล้วมีผลกับงานถัดไป)
   * retryIntervalSec = ระยะรอครั้งแรกของ exponential backoff (อย่างน้อย 1 วินาที)
   */
  async retryPolicy(): Promise<{ maxRetryCount: number; retryIntervalSec: number }> {
    const rows = await this.db.run(listSettings);
    const read = (key: 'retry.maxRetryCount' | 'retry.retryIntervalSec', min: number) => {
      const row = rows.find((r) => r.SettingKey === key);
      let v: unknown;
      try {
        v = row ? JSON.parse(row.SettingValue) : undefined;
      } catch {
        v = undefined;
      }
      return isNumber(v) && v >= min ? Math.floor(v) : DEFAULTS[key];
    };
    return { maxRetryCount: read('retry.maxRetryCount', 0), retryIntervalSec: read('retry.retryIntervalSec', 1) };
  }

  /**
   * GET /settings (ทุก role เพราะ Header ใช้ค่า Approval)
   * ค่า SAP และ AI จริงอยู่ใน .env ไม่ส่งออกไป (BE-7/BE-9 จะแสดงแบบอ่านอย่างเดียวให้ Admin)
   * approverRoles ตายตัวที่ APPROVER ตามสิทธิ์ so.approve
   */
  async get(role: Role): Promise<AppSettingsDto> {
    const rows = await this.db.run(listSettings);
    const values: Values = new Map();
    for (const r of rows) {
      try {
        values.set(r.SettingKey, JSON.parse(r.SettingValue));
      } catch {
        // CHECK ใน DB กันไว้แล้ว ถ้ายังเสียใช้ค่าเริ่มต้น
      }
    }
    const approvalRow = rows.find((r) => r.SettingKey === 'approval.approvalEnabled');
    const changedByUser = approvalRow && approvalRow.UpdatedBy !== 'system';
    const lang = pick(values, 'general.defaultLanguage', isString);
    const isAdmin = role === 'ADMIN';

    return {
      general: {
        companyName: pick(values, 'general.companyName', isString),
        defaultLanguage: lang === 'en' ? 'en' : 'th',
        timezone: pick(values, 'general.timezone', isString),
      },
      sap: { serviceLayerUrl: '', companyDatabase: '', username: '', passwordMasked: '' },
      ai: {
        provider: isAdmin ? 'Mock AI Provider' : '',
        model: isAdmin ? 'mock' : '',
        confidenceThreshold: AI_CONFIDENCE_THRESHOLD,
        apiKeyMasked: '',
      },
      document: {
        maxFileSizeMb: pick(values, 'document.maxFileSizeMb', isNumber),
        allowedFileTypes: pick(values, 'document.allowedFileTypes', isStringArray),
        defaultWarehouse: pick(values, 'document.defaultWarehouse', isString),
        defaultVatGroup: pick(values, 'document.defaultVatGroup', isString),
      },
      approval: {
        approvalEnabled: pick(values, 'approval.approvalEnabled', isBool),
        ...(changedByUser ? { approvalChangedBy: approvalRow.UpdatedBy, approvalChangedAt: approvalRow.UpdatedAt.toISOString() } : {}),
        amountThreshold: pick(values, 'approval.amountThreshold', isNumber),
        approverRoles: (['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'] as const).filter((r) => hasPermission(r, 'so.approve')),
      },
      retry: {
        maxRetryCount: pick(values, 'retry.maxRetryCount', isNumber),
        retryIntervalSec: pick(values, 'retry.retryIntervalSec', isNumber),
      },
      notification: {
        emailEnabled: pick(values, 'notification.emailEnabled', isBool),
        notifyOnError: pick(values, 'notification.notifyOnError', isBool),
        notifyOnPendingApproval: pick(values, 'notification.notifyOnPendingApproval', isBool),
      },
    };
  }
}
