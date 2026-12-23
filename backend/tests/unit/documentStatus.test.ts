import { describe, expect, it } from 'vitest';
import {
  ADMIN_CANCELLABLE_STATUSES,
  allowedTransitions,
  canTransition,
  DOCUMENT_STATUSES,
  HIDDEN_BY_DEFAULT_STATUSES,
  isReuploadable,
  SALES_CANCELLABLE_STATUSES,
  type DocumentStatus,
} from '../../src/domain/documentStatus.js';
import { cancellableStatuses, documentScope } from '../../src/services/document.service.js';

/** คู่ from → to ทั้งหมดจาก backend/docs/STATE_MACHINE.md ข้อ 3 (#1–#37) เขียนแยกจากโค้ดเพื่อเทียบกัน */
const EXPECTED: [DocumentStatus, DocumentStatus][] = [
  ['NEW', 'QUEUED'],
  ['QUEUED', 'PROCESSING'],
  ['PROCESSING', 'EXTRACTED'], ['PROCESSING', 'NEED_REVIEW'],
  ['EXTRACTED', 'MAPPED'], ['EXTRACTED', 'NEED_MAPPING'],
  ['MAPPED', 'VALIDATED'], ['MAPPED', 'NEED_REVIEW'], ['MAPPED', 'DUPLICATE'],
  ['VALIDATED', 'PENDING_REVIEW'],
  ['PROCESSING', 'RETRY_WAIT'], ['EXTRACTED', 'RETRY_WAIT'], ['MAPPED', 'RETRY_WAIT'],
  ['PROCESSING', 'ERROR'], ['EXTRACTED', 'ERROR'], ['MAPPED', 'ERROR'],
  ['PROCESSING', 'QUEUED'], ['EXTRACTED', 'QUEUED'], ['MAPPED', 'QUEUED'],
  ['NEED_MAPPING', 'PENDING_REVIEW'], ['NEED_MAPPING', 'QUEUED'],
  ['NEED_REVIEW', 'PENDING_REVIEW'],
  ['NEED_MAPPING', 'REJECTED'], ['PENDING_REVIEW', 'REJECTED'], ['NEED_REVIEW', 'REJECTED'],
  ['PENDING_REVIEW', 'PENDING_APPROVAL'], ['PENDING_REVIEW', 'APPROVED'],
  ['PENDING_APPROVAL', 'APPROVED'], ['PENDING_APPROVAL', 'NEED_REVIEW'], ['PENDING_APPROVAL', 'REJECTED'],
  ['APPROVED', 'POSTING'],
  ['POSTING', 'COMPLETED'], ['POSTING', 'NEED_REVIEW'], ['POSTING', 'RETRY_WAIT'], ['POSTING', 'ERROR'],
  ['POSTING', 'POSTING_UNKNOWN'], ['POSTING', 'APPROVED'],
  ['POSTING_UNKNOWN', 'COMPLETED'], ['POSTING_UNKNOWN', 'ERROR'],
  ['RETRY_WAIT', 'PROCESSING'], ['RETRY_WAIT', 'POSTING'],
  ['ERROR', 'QUEUED'], ['ERROR', 'APPROVED'], ['ERROR', 'NEED_REVIEW'],
  ['DUPLICATE', 'NEED_REVIEW'],
  // #37 ยกเลิก (BE-4.1)
  ['QUEUED', 'CANCELLED'], ['PROCESSING', 'CANCELLED'], ['EXTRACTED', 'CANCELLED'], ['MAPPED', 'CANCELLED'],
  ['VALIDATED', 'CANCELLED'], ['NEED_MAPPING', 'CANCELLED'], ['PENDING_REVIEW', 'CANCELLED'], ['NEED_REVIEW', 'CANCELLED'],
  ['PENDING_APPROVAL', 'CANCELLED'], ['DUPLICATE', 'CANCELLED'], ['RETRY_WAIT', 'CANCELLED'], ['ERROR', 'CANCELLED'],
];

const key = ([a, b]: [string, string]) => `${a}→${b}`;

describe('state machine ของเอกสาร', () => {
  it('คู่ที่อนุญาตตรงกับตารางใน STATE_MACHINE.md ทุกคู่ ไม่ขาดไม่เกิน', () => {
    expect(allowedTransitions().map(key).sort()).toEqual(EXPECTED.map(key).sort());
  });

  it('ทุกคู่ที่ไม่อยู่ในตารางถูกปฏิเสธ', () => {
    const allowed = new Set(EXPECTED.map(key));
    let rejected = 0;
    for (const from of DOCUMENT_STATUSES) {
      for (const to of DOCUMENT_STATUSES) {
        if (allowed.has(key([from, to]))) continue;
        expect(canTransition(from, to), key([from, to])).toBe(false);
        rejected += 1;
      }
    }
    expect(DOCUMENT_STATUSES).toHaveLength(19);
    expect(rejected).toBe(19 * 19 - EXPECTED.length);
  });

  it('COMPLETED, REJECTED และ CANCELLED เป็นสถานะสุดท้าย', () => {
    for (const to of DOCUMENT_STATUSES) {
      expect(canTransition('COMPLETED', to)).toBe(false);
      expect(canTransition('REJECTED', to)).toBe(false);
      expect(canTransition('CANCELLED', to)).toBe(false);
    }
  });

  it('POSTING_UNKNOWN ไปทาง retry ไม่ได้ (ต้องตรวจ SAP ก่อน)', () => {
    for (const to of ['RETRY_WAIT', 'QUEUED', 'POSTING', 'APPROVED'] as const) expect(canTransition('POSTING_UNKNOWN', to)).toBe(false);
  });

  it('ข้ามขั้นไม่ได้ เช่น QUEUED → PENDING_REVIEW, NEW → PROCESSING', () => {
    expect(canTransition('QUEUED', 'PENDING_REVIEW')).toBe(false);
    expect(canTransition('NEW', 'PROCESSING')).toBe(false);
    expect(canTransition('PENDING_APPROVAL', 'POSTING')).toBe(false);
  });
});

describe('documentScope: Sales เห็นเฉพาะของตัวเอง', () => {
  it('SALES ได้ userId ของตัวเอง role อื่นเห็นทั้งหมด (null)', () => {
    expect(documentScope({ role: 'SALES', userId: '42' })).toBe('42');
    for (const role of ['REVIEWER', 'APPROVER', 'ADMIN'] as const) expect(documentScope({ role, userId: '7' })).toBeNull();
  });
});

describe('ยกเลิกเอกสาร (#37)', () => {
  it('เอกสารที่อนุมัติแล้ว ส่ง SAP แล้ว หรือเป็นสถานะสุดท้าย ยกเลิกไม่ได้', () => {
    for (const from of ['NEW', 'APPROVED', 'POSTING', 'POSTING_UNKNOWN', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const) {
      expect(canTransition(from, 'CANCELLED'), from).toBe(false);
      expect(ADMIN_CANCELLABLE_STATUSES as readonly string[]).not.toContain(from);
    }
  });

  it('ทุกสถานะใน ADMIN_CANCELLABLE_STATUSES เปลี่ยนเป็น CANCELLED ได้ และ Sales เป็นส่วนหนึ่งของ Admin', () => {
    for (const s of ADMIN_CANCELLABLE_STATUSES) expect(canTransition(s, 'CANCELLED'), s).toBe(true);
    for (const s of SALES_CANCELLABLE_STATUSES) expect(ADMIN_CANCELLABLE_STATUSES as readonly string[]).toContain(s);
  });

  it('สิทธิ์: Sales = QUEUED, Admin = ทุกสถานะที่ยังไม่อนุมัติ, Reviewer และ Approver = ไม่มี', () => {
    expect(cancellableStatuses('SALES')).toEqual(['QUEUED']);
    expect(cancellableStatuses('ADMIN')).toEqual(ADMIN_CANCELLABLE_STATUSES);
    expect(cancellableStatuses('REVIEWER')).toEqual([]);
    expect(cancellableStatuses('APPROVER')).toEqual([]);
  });

  it('ไฟล์ของเอกสาร REJECTED และ CANCELLED อัปโหลดซ้ำได้ สถานะอื่นไม่ได้', () => {
    expect(DOCUMENT_STATUSES.filter(isReuploadable)).toEqual(['REJECTED', 'CANCELLED']);
  });

  it('รายการปกติซ่อนเฉพาะ CANCELLED', () => {
    expect(HIDDEN_BY_DEFAULT_STATUSES).toEqual(['CANCELLED']);
  });
});
