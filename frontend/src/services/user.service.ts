import type { ResetPasswordResponse, User, UserRequest } from '@/types';
import { mockStore } from '@/mocks/store';
import { pushAudit } from '@/mocks/workflow';
import type { MockDb } from '@/mocks/db-types';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { assertAccess, delay, nextId, notFound } from './mock-utils';

const FIELDS: (keyof UserRequest)[] = ['fullName', 'email', 'department', 'role'];

/** ต้องเหลือ Admin ที่ใช้งานได้อย่างน้อย 1 คนเสมอ */
const assertAdminRemains = (db: MockDb) => {
  if (!db.users.some((u) => u.role === 'ADMIN' && u.status === 'ACTIVE')) throw new Error('ต้องมี Admin ที่ใช้งานได้อย่างน้อย 1 คน');
};

export const userService = {
  async list(): Promise<User[]> {
    if (!USE_MOCK) return unwrap(http.get('/users'));
    await delay();
    return mockStore.get().users;
  },

  /** เพิ่ม (ไม่ระบุ id) หรือแก้ไขผู้ใช้ — Username เปลี่ยนไม่ได้หลังสร้าง เพราะอ้างอิงใน Audit Log */
  async save(req: UserRequest, id?: string): Promise<void> {
    if (!USE_MOCK) return unwrap(id ? http.put(`/users/${id}`, req) : http.post('/users', req));
    await delay();
    const actor = assertAccess('users');
    mockStore.update((db) => {
      if (!id) {
        const username = req.username.trim().toLowerCase();
        if (db.users.some((u) => u.username.toLowerCase() === username)) throw new Error(`Username "${username}" มีอยู่แล้ว`);
        db.users.push({ ...req, username, id: nextId('USR', db.users, 2), status: 'ACTIVE' });
        pushAudit(db, { username: actor.username, action: 'USER', fieldName: username, newValue: `เพิ่มผู้ใช้ (${req.role})`, result: 'SUCCESS' });
        return;
      }
      const user = db.users.find((u) => u.id === id);
      if (!user) throw notFound('ผู้ใช้', id);
      if (user.id === actor.id && req.role !== user.role) throw new Error('เปลี่ยน Role ของตัวเองไม่ได้');
      FIELDS.filter((f) => user[f] !== req[f]).forEach((f) => {
        pushAudit(db, { username: actor.username, action: 'USER', fieldName: `${user.username} ${f}`, oldValue: user[f], newValue: req[f], result: 'SUCCESS' });
        Object.assign(user, { [f]: req[f] });
      });
      assertAdminRemains(db);
    });
  },

  /** ออกรหัสผ่านชั่วคราว (Backend เท่านั้น ระบบจำลองใช้รหัสผ่านทดลองร่วมกัน) */
  async resetPassword(id: string): Promise<ResetPasswordResponse> {
    if (USE_MOCK) throw new Error('ระบบจำลองใช้รหัสผ่านทดลองร่วมกัน ไม่มีการรีเซ็ตรหัสผ่าน');
    return unwrap(http.post(`/users/${id}/reset-password`));
  },

  async setActive(id: string, active: boolean): Promise<void> {
    if (!USE_MOCK) return unwrap(http.put(`/users/${id}/status`, { active }));
    await delay();
    const actor = assertAccess('users');
    if (id === actor.id) throw new Error('ปิดใช้งานบัญชีของตัวเองไม่ได้');
    mockStore.update((db) => {
      const user = db.users.find((u) => u.id === id);
      if (!user) throw notFound('ผู้ใช้', id);
      const status = active ? 'ACTIVE' : 'INACTIVE';
      if (user.status === status) return;
      pushAudit(db, { username: actor.username, action: 'USER', fieldName: `${user.username} status`, oldValue: user.status, newValue: status, result: 'SUCCESS' });
      user.status = status;
      assertAdminRemains(db);
    });
  },
};
