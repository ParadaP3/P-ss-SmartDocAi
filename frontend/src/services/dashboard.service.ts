import dayjs from 'dayjs';
import type {
  DashboardData,
  DashboardQuery,
  DocumentStatus,
  PendingTask,
  PoDocument,
  Role,
  StatusDistributionPoint,
} from '@/types';
import { STATUS_GROUPS } from '@/constants/status';
import { PATHS } from '@/constants/routes';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

/** ตัวเลขสุ่มแบบคงที่ตามวันที่ (เพื่อให้กราฟจำลองไม่เปลี่ยนทุกครั้งที่ Refresh) */
const seeded = (key: string, min: number, max: number) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return min + (Math.abs(h) % (max - min + 1));
};

const inGroup = (s: DocumentStatus, g: keyof typeof STATUS_GROUPS) => STATUS_GROUPS[g].includes(s);

const tasksFor = (role: Role, docs: PoDocument[]): PendingTask[] => {
  const mk = (d: PoDocument, title: string, link: string): PendingTask => ({
    id: `TASK-${d.id}`,
    title,
    documentId: d.id,
    status: d.status,
    link,
    createdAt: d.submittedAt ?? d.uploadedAt,
  });
  const review = docs.filter((d) => inGroup(d.status, 'pendingReview')).map((d) => mk(d, 'ตรวจสอบข้อมูล Sales Order', `${PATHS.review}/${d.id}`));
  const approve = docs.filter((d) => d.status === 'PENDING_APPROVAL').map((d) => mk(d, 'อนุมัติ Sales Order', `${PATHS.approval}/${d.id}`));
  // Processing Monitor ใช้ได้เฉพาะ Admin, Reviewer ไปแก้ที่หน้า Documents (ปุ่ม Retry)
  const errors = docs
    .filter((d) => inGroup(d.status, 'error'))
    .map((d) => mk(d, 'แก้ไขปัญหาการประมวลผล', role === 'ADMIN' ? PATHS.processing : PATHS.documents));
  switch (role) {
    case 'SALES':
      return docs
        .filter((d) => d.status === 'ERROR' || d.status === 'REJECTED' || d.status === 'DUPLICATE')
        .map((d) => mk(d, 'เอกสารต้องติดตาม', PATHS.documents));
    case 'REVIEWER':
      return [...review, ...errors];
    case 'APPROVER':
      return approve;
    default:
      return [...approve, ...review, ...errors];
  }
};

export const dashboardService = {
  async get(q: DashboardQuery, role: Role): Promise<DashboardData> {
    if (!USE_MOCK) return unwrap(http.get('/dashboard', { params: { ...q, role } }));
    await delay(400);
    const db = mockStore.get();
    const from = dayjs(q.from).startOf('day');
    const to = dayjs(q.to).endOf('day');
    // เอกสารที่ยกเลิกแล้วไม่นับใน Dashboard (เหมือนรายการเอกสารปกติ)
    const docs = db.documents.filter((d) => {
      const t = dayjs(d.uploadedAt);
      return d.status !== 'CANCELLED' && !t.isBefore(from) && !t.isAfter(to);
    });

    const summary = {
      total: docs.length,
      processing: docs.filter((d) => inGroup(d.status, 'processing')).length,
      pendingReview: docs.filter((d) => inGroup(d.status, 'pendingReview')).length,
      pendingApproval: docs.filter((d) => inGroup(d.status, 'pendingApproval')).length,
      completed: docs.filter((d) => inGroup(d.status, 'completed')).length,
      error: docs.filter((d) => inGroup(d.status, 'error')).length,
    };

    const counts = new Map<DocumentStatus, number>();
    docs.forEach((d) => counts.set(d.status, (counts.get(d.status) ?? 0) + 1));
    const statusDistribution: StatusDistributionPoint[] = [...counts.entries()]
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    // แกนวันที่ (จำกัดไม่เกิน 90 จุด)
    const days: dayjs.Dayjs[] = [];
    for (let d = from; !d.isAfter(to, 'day') && days.length < 90; d = d.add(1, 'day')) days.push(d);

    // กราฟรายวัน: ข้อมูลจริงใน Store + ปริมาณงานย้อนหลังจำลอง
    const dailyProcessing = days.map((d) => {
      const key = d.format('YYYY-MM-DD');
      const actual = docs.filter((x) => dayjs(x.uploadedAt).isSame(d, 'day'));
      const weekend = d.day() === 0 || d.day() === 6;
      const base = weekend ? seeded(key, 0, 3) : seeded(key, 4, 14);
      const err = Math.min(base, seeded(`${key}e`, 0, 2)) + actual.filter((x) => inGroup(x.status, 'error')).length;
      return {
        date: d.format('DD/MM'),
        uploaded: base + actual.length,
        completed: Math.max(0, base - err) + actual.filter((x) => x.status === 'COMPLETED').length,
        error: err,
      };
    });

    const accuracy = days.map((d) => ({
      date: d.format('DD/MM'),
      accuracy: Number((90 + seeded(d.format('YYYYMMDD') + 'a', 0, 80) / 10).toFixed(1)),
    }));

    const processingTime = days.map((d) => ({
      date: d.format('DD/MM'),
      aiSec: seeded(d.format('YYYYMMDD') + 't', 25, 95),
      totalMin: seeded(d.format('YYYYMMDD') + 'm', 18, 75),
    }));

    const monthlySalesOrders = Array.from({ length: 6 }, (_, i) => {
      const m = dayjs().subtract(5 - i, 'month');
      const posted = db.salesOrders.filter((s) => s.status === 'POSTED' && s.postedAt && dayjs(s.postedAt).isSame(m, 'month'));
      const base = seeded(m.format('YYYY-MM'), 35, 80);
      return {
        month: m.format('MMM YY'),
        count: base + posted.length,
        amount: base * seeded(m.format('YYYYMM') + 'v', 18_000, 42_000) + posted.reduce((s, x) => s + x.grandTotal, 0),
      };
    });

    const recentSalesOrders = db.salesOrders
      .filter((s) => s.status === 'POSTED')
      .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''))
      .slice(0, 5);

    const pendingCount = db.processingJobs.filter((j) => j.status === 'QUEUED' || j.status === 'RUNNING').length;
    const failedCount = db.processingJobs.filter((j) => j.status === 'FAILED' || j.status === 'POSTING_UNKNOWN').length;

    return {
      summary,
      dailyProcessing,
      statusDistribution,
      accuracy,
      monthlySalesOrders,
      processingTime,
      recentDocuments: [...docs].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, 6),
      recentSalesOrders,
      pendingTasks: tasksFor(role, db.documents).slice(0, 6),
      systemStatus: [
        { key: 'api', name: 'Backend API', status: 'ONLINE', latencyMs: 42, note: 'Mock' },
        { key: 'sap', name: 'SAP Service Layer', status: failedCount ? 'DEGRADED' : 'ONLINE', latencyMs: 860, note: failedCount ? 'พบ Posting Timeout ล่าสุด' : undefined },
        { key: 'ai', name: 'AI Extraction Service', status: 'ONLINE', latencyMs: 1240 },
        { key: 'db', name: 'SQL Server', status: 'ONLINE', latencyMs: 12 },
        { key: 'queue', name: 'Processing Queue', status: 'ONLINE', note: `รอดำเนินการ ${pendingCount} งาน / ล้มเหลว ${failedCount} งาน` },
      ],
    };
  },
};
