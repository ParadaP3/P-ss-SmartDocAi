import type { ReactNode } from 'react';
import type { Role } from '@/types';
import { useAuth } from '@/contexts/AuthContext';

/** ซ่อน UI ตาม Role (จำลองเท่านั้น — Production ต้องตรวจสิทธิ์ที่ Backend) */
export const RoleGuard = ({ roles, children, fallback = null }: { roles: Role[]; children: ReactNode; fallback?: ReactNode }) => {
  const { user } = useAuth();
  return <>{user && roles.includes(user.role) ? children : fallback}</>;
};
