/** Role ตาม frontend/src/types/user.ts และตาราง Roles */
export const ROLES = ['SALES', 'REVIEWER', 'APPROVER', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_ID: Record<Role, number> = { SALES: 1, REVIEWER: 2, APPROVER: 3, ADMIN: 4 };

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
