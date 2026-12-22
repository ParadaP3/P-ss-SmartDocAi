export type Role = 'SALES' | 'REVIEWER' | 'APPROVER' | 'ADMIN';

export type UserStatus = 'ACTIVE' | 'INACTIVE';

export interface User {
  id: string;
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: Role;
  status: UserStatus;
  lastLogin?: string;
}

/** ผู้ใช้ที่ล็อกอินอยู่ — ไม่มีการเก็บรหัสผ่าน */
export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: Role;
  /** Backend: ต้องเปลี่ยนรหัสผ่านชั่วคราวก่อนใช้งาน (mock ไม่มีค่านี้) */
  mustChangePassword?: boolean;
}
