import type {
  AppNotification,
  AppSettings,
  AuditLog,
  Customer,
  CustomerMapping,
  Item,
  ItemMapping,
  MappingHistory,
  PoDocument,
  ProcessingJob,
  SalesOrder,
  User,
} from '@/types';

/** โครงสร้าง Shared Mock Database ที่ทุกหน้าจอใช้ร่วมกัน */
export interface MockDb {
  version: number;
  seededAt: string;
  customers: Customer[];
  items: Item[];
  users: User[];
  documents: PoDocument[];
  salesOrders: SalesOrder[];
  customerMappings: CustomerMapping[];
  itemMappings: ItemMapping[];
  mappingHistory: MappingHistory[];
  processingJobs: ProcessingJob[];
  auditLogs: AuditLog[];
  notifications: AppNotification[];
  settings: AppSettings;
}
