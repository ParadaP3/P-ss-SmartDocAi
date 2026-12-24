import type { Role } from './roles.js';

/**
 * สิทธิ์ราย role ตาม PROJECT_CONTEXT ข้อ 10 และ API_CONTRACT.md ข้อ 2
 * ทุก route ต้องประกาศ permission ที่ต้องใช้ผ่าน authorize() ห้ามเช็ก role ตรง ๆ ใน controller
 *
 * กฎที่ห้ามเปลี่ยนโดยไม่ได้รับอนุมัติ:
 * - so.approve มีเฉพาะ APPROVER (Admin ไม่มีสิทธิ์อนุมัติ, Q-2)
 * - documents.viewAll ไม่มี SALES: Sales เห็นและเปิดได้เฉพาะเอกสารที่ตัวเองอัปโหลด (Q-3)
 *   ทุก query เอกสารต้องกรองผ่าน documentScope() ใน document.service.ts
 */
const ALL: readonly Role[] = ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'];

export const PERMISSIONS = {
  'dashboard.view': ALL,
  'notifications.view': ALL,
  'settings.view': ALL,
  'settings.manage': ['ADMIN'],
  'users.manage': ['ADMIN'],
  'documents.view': ALL,
  /** เห็นเอกสารของทุกคน (ไม่มี = เห็นเฉพาะที่ตัวเองอัปโหลด) */
  'documents.viewAll': ['REVIEWER', 'APPROVER', 'ADMIN'],
  'documents.upload': ['SALES', 'REVIEWER', 'ADMIN'],
  /**
   * ยกเลิกเอกสาร (BE-4.1) Reviewer และ Approver ไม่มีสิทธิ์ (403)
   * Sales ยกเลิกได้เฉพาะของตัวเองที่ QUEUED (ของคนอื่น = 404 ผ่าน documentScope)
   */
  'documents.cancel': ['SALES', 'ADMIN'],
  /** ยกเลิกเอกสารของทุกคนที่ยังไม่อนุมัติและยังไม่ส่ง SAP (ADMIN_CANCELLABLE_STATUSES) */
  'documents.cancelAny': ['ADMIN'],
  /** หน้า Documents ใช้รายชื่อลูกค้าเป็นตัวกรอง จึงเปิดทุก role (API_CONTRACT.md ข้อ 2 Master Data) */
  'customers.view': ALL,
  'so.review': ['REVIEWER', 'ADMIN'],
  'so.approve': ['APPROVER'],
  'mapping.manage': ['REVIEWER', 'ADMIN'],
  /**
   * หน้า Processing Monitor: ดูทุกงานและ Retry งาน เฉพาะ Admin (ผู้ใช้ตัดสิน 2026-12-24 ตาม BACKEND_PHASES BE-5)
   * ปุ่ม Retry ในหน้า Documents ใช้ documents.upload ตามเดิม
   */
  'processing.view': ['ADMIN'],
  'audit.view': ['APPROVER', 'ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsOf(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => hasPermission(role, p));
}
