import type { Role } from './roles.js';

/**
 * สิทธิ์ราย role ตาม PROJECT_CONTEXT ข้อ 10 และ API_CONTRACT.md ข้อ 2
 * ทุก route ต้องประกาศ permission ที่ต้องใช้ผ่าน authorize() ห้ามเช็ก role ตรง ๆ ใน controller
 *
 * กฎที่ห้ามเปลี่ยนโดยไม่ได้รับอนุมัติ:
 * - so.approve มีเฉพาะ APPROVER (Admin ไม่มีสิทธิ์อนุมัติ, Q-2)
 */
const ALL: readonly Role[] = ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'];

export const PERMISSIONS = {
  'dashboard.view': ALL,
  'notifications.view': ALL,
  'settings.view': ALL,
  'settings.manage': ['ADMIN'],
  'users.manage': ['ADMIN'],
  'documents.view': ALL,
  'documents.upload': ['SALES', 'REVIEWER', 'ADMIN'],
  'so.review': ['REVIEWER', 'ADMIN'],
  'so.approve': ['APPROVER'],
  'mapping.manage': ['REVIEWER', 'ADMIN'],
  'processing.view': ['REVIEWER', 'ADMIN'],
  'audit.view': ['APPROVER', 'ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsOf(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => hasPermission(role, p));
}
