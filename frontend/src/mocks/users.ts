import type { Role, User } from '@/types';

/** ผู้ใช้จำลอง 5 คน */
export const seedUsers: User[] = [
  { id: 'USR-01', username: 'sales', fullName: 'สมชาย ขายดี', email: 'sales@example.com', department: 'Sales', role: 'SALES', status: 'ACTIVE' },
  { id: 'USR-02', username: 'reviewer', fullName: 'สุดา ตรวจละเอียด', email: 'reviewer@example.com', department: 'Sales Admin', role: 'REVIEWER', status: 'ACTIVE' },
  { id: 'USR-03', username: 'approver', fullName: 'ประเสริฐ อนุมัติไว', email: 'approver@example.com', department: 'Sales Management', role: 'APPROVER', status: 'ACTIVE' },
  { id: 'USR-04', username: 'admin', fullName: 'ผู้ดูแล ระบบ', email: 'admin@example.com', department: 'IT', role: 'ADMIN', status: 'ACTIVE' },
  { id: 'USR-05', username: 'sales2', fullName: 'มาลี ยอดขาย', email: 'sales2@example.com', department: 'Sales', role: 'SALES', status: 'INACTIVE' },
];

/**
 * รหัสผ่านจำลองสำหรับ Mock Login เท่านั้น (ไม่ใช่ Production Authentication)
 * ไม่ถูกบันทึกลง LocalStorage
 */
export const MOCK_PASSWORD = 'demo1234';

export const MOCK_ACCOUNTS: { username: string; role: Role }[] = [
  { username: 'sales', role: 'SALES' },
  { username: 'reviewer', role: 'REVIEWER' },
  { username: 'approver', role: 'APPROVER' },
  { username: 'admin', role: 'ADMIN' },
];
