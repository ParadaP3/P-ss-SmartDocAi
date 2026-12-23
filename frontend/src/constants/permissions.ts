import type { Role } from '@/types';
import { PAGES, type PageKey } from './routes';

const rolesOf = (page: PageKey): Role[] => PAGES.find((p) => p.key === page)!.roles;

/** การทำงานที่แสดงใน Permission Matrix — สิทธิ์อ้างอิงจากหน้าที่มีปุ่มนั้นอยู่ */
export const ACTION_PERMISSIONS: { key: string; label: string; roles: Role[] }[] = [
  { key: 'upload', label: 'อัปโหลดเอกสาร', roles: rolesOf('upload') },
  { key: 'export', label: 'Export CSV รายการเอกสารและ Sales Order', roles: rolesOf('documents') },
  { key: 'retryDocument', label: 'Retry Processing จากหน้า Documents', roles: rolesOf('documents') },
  // Sales: เฉพาะเอกสารของตัวเองที่ QUEUED, Admin: ทุกเอกสารที่ยังไม่อนุมัติและยังไม่ส่ง SAP
  { key: 'cancelDocument', label: 'ยกเลิกเอกสาร (ต้องระบุเหตุผล)', roles: ['SALES', 'ADMIN'] },
  { key: 'review', label: 'แก้ไข SO, Validate, Submit หรือ Reject ใน SO Review', roles: rolesOf('review') },
  { key: 'mapping', label: 'เพิ่ม แก้ไข เปิด/ปิด Mapping', roles: rolesOf('customerMapping') },
  { key: 'retryJob', label: 'Retry งานและตรวจสอบผลใน SAP', roles: rolesOf('processing') },
  { key: 'users', label: 'จัดการผู้ใช้งาน', roles: rolesOf('users') },
  { key: 'settings', label: 'แก้ไข Settings และเปิด/ปิด Approval', roles: rolesOf('settings') },
];
