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
  PostingOutcome,
  ProcessingJob,
  SalesOrder,
  User,
} from '@/types';

/** เพิ่มเลขเมื่อโครงสร้างหรือ seed เปลี่ยน — ใช้ทั้งตอนสร้างและตอนตรวจข้อมูลใน LocalStorage */
export const DB_VERSION = 5;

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
  /** ค่าควบคุมตัวจำลอง (ไม่มีใน Production) */
  simulation: { postingOutcome: PostingOutcome };
}
