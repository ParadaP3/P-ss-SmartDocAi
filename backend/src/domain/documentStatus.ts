/**
 * State machine ของเอกสาร ตาม backend/docs/STATE_MACHINE.md ข้อ 3 (ตารางเดียวที่ทุก service ต้องใช้)
 * ห้าม UPDATE Documents.Status ตรง ให้เรียก transitionDocumentStatus() ใน document.repository.ts ซึ่งตรวจกับตารางนี้
 */
export const DOCUMENT_STATUSES = [
  'NEW', 'QUEUED', 'PROCESSING', 'EXTRACTED', 'NEED_MAPPING', 'MAPPED', 'VALIDATED',
  'PENDING_REVIEW', 'NEED_REVIEW', 'PENDING_APPROVAL', 'APPROVED', 'POSTING', 'POSTING_UNKNOWN',
  'COMPLETED', 'DUPLICATE', 'REJECTED', 'RETRY_WAIT', 'ERROR', 'CANCELLED',
] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

type Rule = readonly [no: number, from: readonly DocumentStatus[], to: readonly DocumentStatus[]];

const WORKER_STEPS = ['PROCESSING', 'EXTRACTED', 'MAPPED'] as const;

/**
 * ยกเลิกได้ (#37): ยังไม่อนุมัติและยังไม่ส่งเข้า SAP
 * ไม่มี APPROVED, POSTING, POSTING_UNKNOWN, COMPLETED และสถานะสุดท้าย REJECTED, CANCELLED
 * NEW ไม่มีเพราะเปลี่ยนเป็น QUEUED ใน transaction เดียวกับการอัปโหลด ไม่มีใครเห็น
 * ERROR และ RETRY_WAIT ที่มาจากการส่ง SAP (BE-10) ถูกกันด้วย Documents.ApprovedAt ใน DocumentService.cancel
 */
export const ADMIN_CANCELLABLE_STATUSES = [
  'QUEUED', 'PROCESSING', 'EXTRACTED', 'MAPPED', 'VALIDATED', 'NEED_MAPPING', 'PENDING_REVIEW', 'NEED_REVIEW',
  'PENDING_APPROVAL', 'DUPLICATE', 'RETRY_WAIT', 'ERROR',
] as const satisfies readonly DocumentStatus[];

/** Sales ยกเลิกได้เฉพาะเอกสารของตัวเองที่ยังรอคิว */
export const SALES_CANCELLABLE_STATUSES = ['QUEUED'] as const satisfies readonly DocumentStatus[];

/** [เลขข้อในตาราง, from, to] */
const RULES: readonly Rule[] = [
  [1, ['NEW'], ['QUEUED']],
  [2, ['QUEUED'], ['PROCESSING']],
  [3, ['PROCESSING'], ['EXTRACTED']],
  [4, ['PROCESSING'], ['NEED_REVIEW']],
  [5, ['EXTRACTED'], ['MAPPED']],
  [6, ['EXTRACTED'], ['NEED_MAPPING']],
  [7, ['MAPPED'], ['VALIDATED']],
  [8, ['MAPPED'], ['NEED_REVIEW']],
  [9, ['MAPPED'], ['DUPLICATE']],
  [10, ['VALIDATED'], ['PENDING_REVIEW']],
  [11, WORKER_STEPS, ['RETRY_WAIT']],
  [12, WORKER_STEPS, ['ERROR']],
  [13, WORKER_STEPS, ['QUEUED']],
  [14, ['NEED_MAPPING'], ['PENDING_REVIEW']],
  [15, ['NEED_MAPPING'], ['QUEUED']],
  [16, ['NEED_REVIEW'], ['PENDING_REVIEW']],
  [17, ['NEED_MAPPING', 'PENDING_REVIEW', 'NEED_REVIEW'], ['REJECTED']],
  [18, ['PENDING_REVIEW'], ['PENDING_APPROVAL']],
  [19, ['PENDING_REVIEW'], ['APPROVED']],
  [20, ['PENDING_APPROVAL'], ['APPROVED']],
  [21, ['PENDING_APPROVAL'], ['NEED_REVIEW']],
  [22, ['PENDING_APPROVAL'], ['REJECTED']],
  [23, ['APPROVED'], ['POSTING']],
  [24, ['POSTING'], ['COMPLETED']],
  [25, ['POSTING'], ['NEED_REVIEW']],
  [26, ['POSTING'], ['RETRY_WAIT']],
  [27, ['POSTING'], ['ERROR']],
  [28, ['POSTING'], ['POSTING_UNKNOWN']],
  [29, ['POSTING'], ['APPROVED']],
  [30, ['POSTING_UNKNOWN'], ['COMPLETED']],
  [31, ['POSTING_UNKNOWN'], ['ERROR']],
  [32, ['RETRY_WAIT'], ['PROCESSING', 'POSTING']],
  [33, ['ERROR'], ['QUEUED']],
  [34, ['ERROR'], ['APPROVED']],
  [35, ['ERROR'], ['NEED_REVIEW']],
  [36, ['DUPLICATE'], ['NEED_REVIEW']],
  [37, ADMIN_CANCELLABLE_STATUSES, ['CANCELLED']],
];

const ALLOWED = new Map<DocumentStatus, Set<DocumentStatus>>();
for (const [, froms, tos] of RULES) {
  for (const f of froms) {
    const set = ALLOWED.get(f) ?? new Set<DocumentStatus>();
    tos.forEach((t) => set.add(t));
    ALLOWED.set(f, set);
  }
}

export function canTransition(from: DocumentStatus, to: DocumentStatus): boolean {
  return ALLOWED.get(from)?.has(to) ?? false;
}

/** ทุกคู่ที่อนุญาต (ใช้ใน test) */
export function allowedTransitions(): [DocumentStatus, DocumentStatus][] {
  return [...ALLOWED].flatMap(([from, tos]) => [...tos].map((to) => [from, to] as [DocumentStatus, DocumentStatus]));
}

/** สถานะที่กด Retry จากหน้า Documents ได้ (API_CONTRACT.md ข้อ 2 Documents) */
export const RETRYABLE_STATUSES: readonly DocumentStatus[] = ['ERROR', 'RETRY_WAIT', 'NEED_MAPPING'];

/**
 * ไฟล์ซ้ำกับเอกสารสถานะเหล่านี้ยังอัปโหลดใหม่ได้ (พร้อมคำเตือน)
 * ต้องตรงกับเงื่อนไขของ UQ_Documents_Sha256 (migration 0007)
 */
export const REUPLOADABLE_STATUSES: readonly DocumentStatus[] = ['REJECTED', 'CANCELLED'];

export const isReuploadable = (s: DocumentStatus) => REUPLOADABLE_STATUSES.includes(s);

/** สถานะที่ไม่แสดงในรายการเอกสารปกติ (เลือกในตัวกรองสถานะจึงเห็น) */
export const HIDDEN_BY_DEFAULT_STATUSES: readonly DocumentStatus[] = ['CANCELLED'];
