import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { canAccess, PATHS, type PageKey } from '@/constants/routes';
import { useAuth } from '@/contexts/AuthContext';
import { ForbiddenPage } from '@/pages/ForbiddenPage';

export const RequireAuth = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to={PATHS.login} replace state={{ from: location.pathname }} />;
  return <>{children}</>;
};

/** ตรวจ Role ระดับหน้า (จำลอง) */
export const RequireRole = ({ page, children }: { page: PageKey; children: ReactNode }) => {
  const { user } = useAuth();
  if (!canAccess(user?.role, page)) return <ForbiddenPage />;
  return <>{children}</>;
};
