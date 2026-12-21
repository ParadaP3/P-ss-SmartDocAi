import { useQuery } from '@tanstack/react-query';
import { USE_MOCK } from '@/services/config';
import { settingsService } from '@/services/settings.service';
import { mockStore } from '@/mocks/store';
import type { AppSettings } from '@/types';

const FALLBACK: AppSettings['approval'] = { approvalEnabled: true, amountThreshold: 0, approverRoles: [] };

/** ค่า Approval On/Off ที่ทุกหน้าใช้ร่วมกัน (อัปเดตทันทีเมื่อ Store เปลี่ยน) */
export const useApprovalConfig = (): AppSettings['approval'] => {
  const { data } = useQuery({
    queryKey: ['approval-config'],
    queryFn: settingsService.getApproval,
    placeholderData: () => (USE_MOCK ? mockStore.get().settings.approval : FALLBACK),
  });
  return data ?? FALLBACK;
};
