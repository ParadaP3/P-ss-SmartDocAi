import { describe, expect, it } from 'vitest';
import { bangkokToday, dayAxis, DashboardService } from '../../src/services/dashboard.service.js';

describe('dashboard แบบย่อ', () => {
  it('วันนี้ตามเวลาไทย', () => {
    expect(bangkokToday(new Date('2026-12-21T17:30:00Z'))).toBe('2026-12-22');
    expect(bangkokToday(new Date('2026-12-21T16:59:00Z'))).toBe('2026-12-21');
  });

  it('แกนวันที่ DD/MM ตามช่วง และจำกัด 90 จุด', () => {
    expect(dayAxis({ from: '2026-12-30', to: '2027-01-02' })).toEqual(['30/12', '31/12', '01/01', '02/01']);
    expect(dayAxis({ from: '2026-01-01', to: '2026-12-31' })).toHaveLength(90);
    expect(dayAxis({}, new Date('2026-12-22T00:00:00Z'))).toHaveLength(30);
  });

  it('ตัวเลขเป็น 0 และสถานะ DB ตาม ping', async () => {
    const data = await new DashboardService(async () => false).get({ from: '2026-12-01', to: '2026-12-03' });
    expect(data.summary).toEqual({ total: 0, processing: 0, pendingReview: 0, pendingApproval: 0, completed: 0, error: 0 });
    expect(data.dailyProcessing).toHaveLength(3);
    expect(data.monthlySalesOrders).toHaveLength(6);
    expect(data.systemStatus.find((s) => s.key === 'db')?.status).toBe('OFFLINE');
  });
});
