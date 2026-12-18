import { useQuery } from '@tanstack/react-query';
import type { DashboardQuery } from '@/types';
import { dashboardService } from '@/services/dashboard.service';
import { useAuth } from '@/contexts/AuthContext';

export const useDashboard = (q: DashboardQuery) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['dashboard', q, user?.role],
    queryFn: () => dashboardService.get(q, user!.role),
    enabled: !!user,
  });
};
