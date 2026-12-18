import type { Role } from '@/types';

export const ROLE_LABEL: Record<Role, string> = {
  SALES: 'Sales',
  REVIEWER: 'Reviewer',
  APPROVER: 'Approver',
  ADMIN: 'Admin',
};

export const ROLE_COLOR: Record<Role, string> = {
  SALES: 'blue',
  REVIEWER: 'orange',
  APPROVER: 'purple',
  ADMIN: 'geekblue',
};

export const ALL_ROLES: Role[] = ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'];
