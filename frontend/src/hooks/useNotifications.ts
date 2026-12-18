import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationService } from '@/services/notification.service';

export const useNotifications = () => {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['notifications'], queryFn: notificationService.list });
  const markAllRead = useMutation({
    mutationFn: notificationService.markAllRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  return { ...query, markAllRead };
};
