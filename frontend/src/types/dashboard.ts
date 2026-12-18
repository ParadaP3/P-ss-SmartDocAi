import type { DocumentStatus, PoDocument } from './document';
import type { SalesOrder } from './sales-order';

export interface DashboardSummary {
  total: number;
  processing: number;
  pendingReview: number;
  pendingApproval: number;
  completed: number;
  error: number;
}

export interface DailyProcessingPoint {
  date: string;
  uploaded: number;
  completed: number;
  error: number;
}

export interface StatusDistributionPoint {
  status: DocumentStatus;
  count: number;
}

export interface AccuracyPoint {
  date: string;
  accuracy: number;
}

export interface MonthlySoPoint {
  month: string;
  count: number;
  amount: number;
}

export interface ProcessingTimePoint {
  date: string;
  aiSec: number;
  totalMin: number;
}

export type SystemHealth = 'ONLINE' | 'DEGRADED' | 'OFFLINE';

export interface SystemStatusItem {
  key: string;
  name: string;
  status: SystemHealth;
  latencyMs?: number;
  note?: string;
}

export interface PendingTask {
  id: string;
  title: string;
  documentId: string;
  status: DocumentStatus;
  link: string;
  createdAt: string;
}

export interface DashboardData {
  summary: DashboardSummary;
  dailyProcessing: DailyProcessingPoint[];
  statusDistribution: StatusDistributionPoint[];
  accuracy: AccuracyPoint[];
  monthlySalesOrders: MonthlySoPoint[];
  processingTime: ProcessingTimePoint[];
  recentDocuments: PoDocument[];
  recentSalesOrders: SalesOrder[];
  pendingTasks: PendingTask[];
  systemStatus: SystemStatusItem[];
}

export interface DashboardQuery {
  from: string;
  to: string;
}
