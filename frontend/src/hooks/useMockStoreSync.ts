import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mockStore } from '@/mocks/store';

/** เมื่อ Shared Mock Store เปลี่ยน ให้ทุกหน้าจอโหลดข้อมูลใหม่ */
export const useMockStoreSync = () => {
  const qc = useQueryClient();
  useEffect(() => mockStore.subscribe(() => void qc.invalidateQueries()), [qc]);
};
