import { describe, expect, it } from 'vitest';
import { hasPermission, PERMISSIONS, permissionsOf, type Permission } from '../../src/domain/permissions.js';
import { ROLES } from '../../src/domain/roles.js';

describe('permissions', () => {
  it('อนุมัติ SO ได้เฉพาะ APPROVER (Admin ไม่มีสิทธิ์)', () => {
    expect(ROLES.filter((r) => hasPermission(r, 'so.approve'))).toEqual(['APPROVER']);
    expect(hasPermission('ADMIN', 'so.approve')).toBe(false);
  });

  it('จัดการผู้ใช้และตั้งค่าระบบได้เฉพาะ ADMIN', () => {
    for (const p of ['users.manage', 'settings.manage'] as Permission[]) {
      expect(ROLES.filter((r) => hasPermission(r, p))).toEqual(['ADMIN']);
    }
  });

  it('ทุก role เปิด dashboard, notifications, settings ได้ (หน้าเว็บเรียกหลัง login ทันที)', () => {
    for (const r of ROLES) {
      expect(permissionsOf(r)).toEqual(expect.arrayContaining(['dashboard.view', 'notifications.view', 'settings.view']));
    }
  });

  it('ยกเลิกเอกสาร: Sales และ Admin เท่านั้น, ยกเลิกของทุกคนได้เฉพาะ Admin', () => {
    expect(ROLES.filter((r) => hasPermission(r, 'documents.cancel'))).toEqual(['SALES', 'ADMIN']);
    expect(ROLES.filter((r) => hasPermission(r, 'documents.cancelAny'))).toEqual(['ADMIN']);
  });

  it('ทุก permission มีอย่างน้อย 1 role และใช้ role ที่มีจริง', () => {
    for (const [p, roles] of Object.entries(PERMISSIONS)) {
      expect(roles.length, p).toBeGreaterThan(0);
      for (const r of roles) expect(ROLES).toContain(r);
    }
  });
});
