import type { DocumentStatus } from '@/types';
import { colors } from '@/styles/theme';

export interface StatusStyle {
  label: string;
  labelTh: string;
  color: string;
  bg: string;
}

const neutral = { color: '#475569', bg: '#F1F5F9' };
const blue = { color: '#1D4ED8', bg: '#EFF6FF' };
const navy = { color: colors.navy, bg: colors.navySoft };
const cyan = { color: '#0E7490', bg: '#ECFEFF' };
const orange = { color: '#C2410C', bg: '#FFF7ED' };
const green = { color: '#15803D', bg: '#F0FDF4' };
const red = { color: '#B91C1C', bg: '#FEF2F2' };
const purple = { color: '#7E22CE', bg: '#FAF5FF' };

/** สีสถานะเอกสารจากส่วนกลาง — ใช้ร่วมกันทุกหน้าจอ */
export const STATUS_CONFIG: Record<DocumentStatus, StatusStyle> = {
  NEW: { label: 'New', labelTh: 'ใหม่', ...neutral },
  QUEUED: { label: 'Queued', labelTh: 'รอคิว', ...neutral },
  PROCESSING: { label: 'Processing', labelTh: 'กำลังประมวลผล', ...blue },
  EXTRACTED: { label: 'Extracted', labelTh: 'อ่านข้อมูลแล้ว', ...cyan },
  NEED_MAPPING: { label: 'Need Mapping', labelTh: 'ต้อง Mapping', ...orange },
  MAPPED: { label: 'Mapped', labelTh: 'Mapping แล้ว', ...cyan },
  VALIDATED: { label: 'Validated', labelTh: 'ตรวจสอบผ่าน', ...navy },
  PENDING_REVIEW: { label: 'Pending Review', labelTh: 'รอตรวจสอบ', ...orange },
  NEED_REVIEW: { label: 'Need Review', labelTh: 'ต้องตรวจแก้', ...orange },
  PENDING_APPROVAL: { label: 'Pending Approval', labelTh: 'รออนุมัติ', ...purple },
  APPROVED: { label: 'Approved', labelTh: 'อนุมัติแล้ว', ...green },
  POSTING: { label: 'Posting', labelTh: 'กำลังส่ง SAP', ...blue },
  POSTING_UNKNOWN: { label: 'Posting Unknown', labelTh: 'ไม่ทราบผลการส่ง', color: '#A16207', bg: '#FEFCE8' },
  COMPLETED: { label: 'Completed', labelTh: 'สำเร็จ', color: '#FFFFFF', bg: colors.success },
  DUPLICATE: { label: 'Duplicate', labelTh: 'เอกสารซ้ำ', ...neutral },
  REJECTED: { label: 'Rejected', labelTh: 'ปฏิเสธ', ...red },
  RETRY_WAIT: { label: 'Retry Wait', labelTh: 'รอลองใหม่', ...orange },
  ERROR: { label: 'Error', labelTh: 'ผิดพลาด', color: '#FFFFFF', bg: colors.error },
  CANCELLED: { label: 'Cancelled', labelTh: 'ยกเลิกแล้ว', color: '#64748B', bg: '#F8FAFC' },
};

export const ALL_STATUSES = Object.keys(STATUS_CONFIG) as DocumentStatus[];

/**
 * ยกเลิกเอกสาร (ต้องตรงกับ backend/src/domain/documentStatus.ts, Backend ตรวจซ้ำเสมอ)
 * Admin: ยังไม่อนุมัติและยังไม่ส่ง SAP, Sales: เฉพาะของตัวเองที่ยังรอคิว, Reviewer/Approver: ไม่มีสิทธิ์
 */
export const ADMIN_CANCELLABLE_STATUSES: DocumentStatus[] = [
  'QUEUED', 'PROCESSING', 'EXTRACTED', 'MAPPED', 'VALIDATED', 'NEED_MAPPING', 'PENDING_REVIEW', 'NEED_REVIEW',
  'PENDING_APPROVAL', 'DUPLICATE', 'RETRY_WAIT', 'ERROR',
];
export const SALES_CANCELLABLE_STATUSES: DocumentStatus[] = ['QUEUED'];

/** ไฟล์ซ้ำกับเอกสารสถานะนี้อัปโหลดใหม่ได้ (พร้อมคำเตือน) */
export const REUPLOADABLE_STATUSES: DocumentStatus[] = ['REJECTED', 'CANCELLED'];

/** ไม่แสดงในรายการเอกสารปกติ เลือกในตัวกรองสถานะจึงเห็น */
export const HIDDEN_BY_DEFAULT_STATUSES: DocumentStatus[] = ['CANCELLED'];

/** สถานะที่ยังแก้ไขข้อมูล SO ได้ (หลัง Submit/Approve ห้ามแก้ไขโดยตรง) */
export const EDITABLE_STATUSES: DocumentStatus[] = ['EXTRACTED', 'NEED_MAPPING', 'MAPPED', 'VALIDATED', 'PENDING_REVIEW', 'NEED_REVIEW'];

/** กลุ่มสถานะสำหรับ Summary Card / Filter */
export type StatusGroup = 'total' | 'processing' | 'pendingReview' | 'pendingApproval' | 'completed' | 'error';

export const STATUS_GROUPS: Record<Exclude<StatusGroup, 'total'>, DocumentStatus[]> = {
  processing: ['NEW', 'QUEUED', 'PROCESSING', 'EXTRACTED', 'MAPPED', 'VALIDATED', 'APPROVED', 'POSTING'],
  pendingReview: ['PENDING_REVIEW', 'NEED_REVIEW', 'NEED_MAPPING'],
  pendingApproval: ['PENDING_APPROVAL'],
  completed: ['COMPLETED'],
  error: ['ERROR', 'POSTING_UNKNOWN', 'RETRY_WAIT'],
};
