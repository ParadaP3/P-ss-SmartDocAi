export type DocumentStatus =
  | 'NEW'
  | 'QUEUED'
  | 'PROCESSING'
  | 'EXTRACTED'
  | 'NEED_MAPPING'
  | 'MAPPED'
  | 'VALIDATED'
  | 'PENDING_REVIEW'
  | 'NEED_REVIEW'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'POSTING'
  | 'POSTING_UNKNOWN'
  | 'COMPLETED'
  | 'DUPLICATE'
  | 'REJECTED'
  | 'RETRY_WAIT'
  | 'ERROR'
  | 'CANCELLED';

export type FileType = 'PDF' | 'JPG' | 'JPEG' | 'PNG';

export interface PoDocument {
  id: string;
  fileName: string;
  fileType: FileType;
  fileSize: number; // bytes
  sha256: string;
  customerPo?: string;
  customerId?: string;
  customerName?: string;
  uploadedBy: string;
  uploadedAt: string; // ISO
  status: DocumentStatus;
  processingTimeSec?: number;
  aiConfidence?: number; // 0-100
  documentTotal?: number;
  salesOrderId?: string;
  submittedBy?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectReason?: string;
  /** เหตุผลที่ผู้อนุมัติส่งกลับแก้ไขล่าสุด */
  returnReason?: string;
  errorMessage?: string;
  /** ยกเลิกเอกสาร (BE-4.1): เหตุผล ผู้ยกเลิก และเวลา */
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  /** path ไฟล์ตัวอย่างใน public/ (ไม่เก็บไฟล์จริงใน LocalStorage) */
  sampleFileUrl?: string;
}
