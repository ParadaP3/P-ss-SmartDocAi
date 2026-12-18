import type { Role } from '@/types';

export const PATHS = {
  login: '/login',
  dashboard: '/dashboard',
  upload: '/upload',
  documents: '/documents',
  review: '/review',
  approval: '/approval',
  salesOrders: '/sales-orders',
  customerMapping: '/mapping/customers',
  itemMapping: '/mapping/items',
  processing: '/admin/processing',
  auditLog: '/admin/audit-log',
  users: '/admin/users',
  settings: '/admin/settings',
} as const;

export type PageKey = Exclude<keyof typeof PATHS, 'login'>;

export type MenuGroup = 'WORKSPACE' | 'MASTER DATA' | 'ADMINISTRATION';

export interface PageMeta {
  key: PageKey;
  path: string;
  screen: string;
  title: string;
  titleTh: string;
  group: MenuGroup;
  roles: Role[];
}

const ALL: Role[] = ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'];

/**
 * Metadata กลางของทุกหน้าจอ (ใช้กับ Sidebar, Breadcrumb และ Route Guard)
 * หมายเหตุ: การซ่อนเมนูตาม Role เป็นการจำลองเท่านั้น Production ต้องตรวจสิทธิ์ที่ Backend
 */
export const PAGES: PageMeta[] = [
  { key: 'dashboard', path: PATHS.dashboard, screen: 'SCREEN 02', title: 'Dashboard', titleTh: 'ภาพรวมระบบ', group: 'WORKSPACE', roles: ALL },
  { key: 'upload', path: PATHS.upload, screen: 'SCREEN 03', title: 'Upload Document', titleTh: 'อัปโหลดเอกสาร', group: 'WORKSPACE', roles: ['SALES', 'REVIEWER', 'ADMIN'] },
  { key: 'documents', path: PATHS.documents, screen: 'SCREEN 04', title: 'Documents', titleTh: 'รายการเอกสาร', group: 'WORKSPACE', roles: ALL },
  { key: 'review', path: PATHS.review, screen: 'SCREEN 05', title: 'SO Review', titleTh: 'ตรวจสอบ Sales Order', group: 'WORKSPACE', roles: ['REVIEWER', 'ADMIN'] },
  { key: 'approval', path: PATHS.approval, screen: 'SCREEN 06', title: 'Approval Center', titleTh: 'ศูนย์อนุมัติ', group: 'WORKSPACE', roles: ['APPROVER', 'ADMIN'] },
  { key: 'salesOrders', path: PATHS.salesOrders, screen: 'SCREEN 07', title: 'Sales Order History', titleTh: 'ประวัติ Sales Order', group: 'WORKSPACE', roles: ALL },
  { key: 'customerMapping', path: PATHS.customerMapping, screen: 'SCREEN 08', title: 'Customer Mapping', titleTh: 'Mapping ลูกค้า', group: 'MASTER DATA', roles: ['REVIEWER', 'ADMIN'] },
  { key: 'itemMapping', path: PATHS.itemMapping, screen: 'SCREEN 09', title: 'Item Mapping', titleTh: 'Mapping สินค้า', group: 'MASTER DATA', roles: ['REVIEWER', 'ADMIN'] },
  { key: 'processing', path: PATHS.processing, screen: 'SCREEN 10', title: 'Processing Monitor', titleTh: 'ติดตามการประมวลผล', group: 'ADMINISTRATION', roles: ['REVIEWER', 'ADMIN'] },
  { key: 'auditLog', path: PATHS.auditLog, screen: 'SCREEN 11', title: 'Audit Log', titleTh: 'ประวัติการทำงาน', group: 'ADMINISTRATION', roles: ['APPROVER', 'ADMIN'] },
  { key: 'users', path: PATHS.users, screen: 'SCREEN 12', title: 'User Management', titleTh: 'จัดการผู้ใช้งาน', group: 'ADMINISTRATION', roles: ['ADMIN'] },
  { key: 'settings', path: PATHS.settings, screen: 'SCREEN 13', title: 'Settings', titleTh: 'ตั้งค่าระบบ', group: 'ADMINISTRATION', roles: ['ADMIN'] },
];

export const MENU_GROUPS: MenuGroup[] = ['WORKSPACE', 'MASTER DATA', 'ADMINISTRATION'];

export const canAccess = (role: Role | undefined, page: PageKey): boolean => {
  if (!role) return false;
  const meta = PAGES.find((p) => p.key === page);
  return !!meta && meta.roles.includes(role);
};

export const findPageByPath = (pathname: string): PageMeta | undefined =>
  PAGES.find((p) => pathname === p.path || pathname.startsWith(`${p.path}/`));
