import type { DbPing } from './health.service.js';

/**
 * Dashboard แบบย่อของ BE-3: ตัวเลขเป็น 0 และกราฟว่าง เพื่อให้หน้าเว็บเปิดได้เมื่อปิด mock
 * ตัวเลขจริงทำใน BE-10 (ไม่ใช้ role จาก query string ใช้ role จาก session เท่านั้น)
 */
export interface DashboardQuery {
  from?: string;
  to?: string;
}

const DAY_MS = 86_400_000;
const MAX_DAYS = 90;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** วันนี้ตามเวลา Asia/Bangkok (UTC+7 ไม่มี daylight saving) ในรูป YYYY-MM-DD */
export function bangkokToday(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function parseDay(s: string): number {
  return Date.parse(`${s}T00:00:00Z`);
}

function ddmm(t: number): string {
  const d = new Date(t);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** แกนวันที่ from..to (ไม่เกิน 90 จุด) ค่าเริ่มต้น 30 วันล่าสุด */
export function dayAxis(q: DashboardQuery, now = new Date()): string[] {
  const today = parseDay(bangkokToday(now));
  const to = q.to ? parseDay(q.to) : today;
  const from = q.from ? parseDay(q.from) : to - 29 * DAY_MS;
  const days: string[] = [];
  for (let t = from; t <= to && days.length < MAX_DAYS; t += DAY_MS) days.push(ddmm(t));
  return days;
}

function lastSixMonths(now = new Date()): string[] {
  const [y, m] = bangkokToday(now).split('-').map(Number) as [number, number];
  return Array.from({ length: 6 }, (_, i) => {
    const idx = y * 12 + (m - 1) - (5 - i);
    return `${MONTHS[idx % 12]} ${String(Math.floor(idx / 12)).slice(-2)}`;
  });
}

export class DashboardService {
  constructor(private readonly pingDb: DbPing) {}

  async get(q: DashboardQuery) {
    const days = dayAxis(q);
    let dbUp = false;
    try {
      dbUp = await this.pingDb();
    } catch {
      dbUp = false;
    }
    const notYet = (phase: string) => ({ status: 'OFFLINE' as const, note: `ยังไม่เปิดใช้งาน (${phase})` });
    return {
      summary: { total: 0, processing: 0, pendingReview: 0, pendingApproval: 0, completed: 0, error: 0 },
      dailyProcessing: days.map((date) => ({ date, uploaded: 0, completed: 0, error: 0 })),
      statusDistribution: [],
      accuracy: [],
      monthlySalesOrders: lastSixMonths().map((month) => ({ month, count: 0, amount: 0 })),
      processingTime: [],
      recentDocuments: [],
      recentSalesOrders: [],
      pendingTasks: [],
      systemStatus: [
        { key: 'api', name: 'Backend API', status: 'ONLINE' as const },
        { key: 'db', name: 'SQL Server', status: dbUp ? ('ONLINE' as const) : ('OFFLINE' as const) },
        { key: 'sap', name: 'SAP Service Layer', ...notYet('BE-7') },
        { key: 'ai', name: 'AI Extraction Service', ...notYet('BE-5') },
        { key: 'queue', name: 'Processing Queue', ...notYet('BE-5') },
      ],
    };
  }
}
