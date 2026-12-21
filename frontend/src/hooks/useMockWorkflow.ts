import { useEffect } from 'react';
import { runDueJobs } from '@/mocks/workflow';
import { USE_MOCK } from '@/services/config';

/** เดินตัวจำลอง Background Processing — เฉพาะแท็บที่เปิดอยู่ เพื่อไม่ให้หลายแท็บทำงานเดียวกันซ้ำ */
export const useMockWorkflow = () => {
  useEffect(() => {
    if (!USE_MOCK) return;
    const t = setInterval(() => {
      if (!document.hidden) runDueJobs();
    }, 1000);
    return () => clearInterval(t);
  }, []);
};
