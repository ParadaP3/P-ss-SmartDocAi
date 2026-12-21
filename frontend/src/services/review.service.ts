import type { DocumentStatus, PoDocument, SalesOrder, ValidationResult } from '@/types';
import { mockStore } from '@/mocks/store';
import { approveAndEnqueue, contextOf, pushNotification } from '@/mocks/workflow';
import { calcTotals, recalcLines } from '@/utils/so-calc';
import { diffSalesOrder } from '@/utils/so-diff';
import { hasValidationError, validateSalesOrder, type ValidationContext } from '@/utils/so-validation';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, currentUsername, delay, notFound } from './mock-utils';

/** สถานะที่ยังแก้ไขข้อมูล SO ได้ (หลัง Submit/Approve ห้ามแก้ไขโดยตรง) */
export const EDITABLE_STATUSES: DocumentStatus[] = ['EXTRACTED', 'NEED_MAPPING', 'MAPPED', 'VALIDATED', 'PENDING_REVIEW', 'NEED_REVIEW'];

/** สถานะที่แสดงในรายการรอตรวจ */
export const REVIEW_QUEUE_STATUSES: DocumentStatus[] = ['PENDING_REVIEW', 'NEED_REVIEW', 'NEED_MAPPING'];

export interface ReviewData {
  document: PoDocument;
  salesOrder?: SalesOrder;
  context: ValidationContext;
}

const buildContext = (): ValidationContext => contextOf(mockStore.get());

/** ค่า Approval อาจถูกเปลี่ยนระหว่างที่หน้าจอเปิดอยู่ จึงตรวจซ้ำก่อนส่ง */
const assertApprovalMode = (expected: boolean) => {
  if (mockStore.get().settings.approval.approvalEnabled !== expected)
    throw new Error(`ขั้นตอน Approval เพิ่งถูก${expected ? 'ปิด' : 'เปิด'} กรุณาตรวจสอบและดำเนินการอีกครั้ง`);
};

/** คำนวณยอดรวมใหม่และเขียนกลับเข้า SO */
const withTotals = (so: SalesOrder): SalesOrder => {
  const lines = recalcLines(so.lines, so.priceMode);
  const t = calcTotals(lines, so.priceMode);
  return { ...so, lines, subtotal: t.subtotal, discountAmount: t.discountAmount, netAmount: t.netAmount, vatAmount: t.vatAmount, grandTotal: t.grandTotal };
};

const writeSo = (so: SalesOrder) =>
  mockStore.update((db) => {
    const i = db.salesOrders.findIndex((s) => s.id === so.id);
    if (i >= 0) db.salesOrders[i] = so;
  });

const setDocStatus = (documentId: string, status: DocumentStatus, extra: Partial<PoDocument> = {}) =>
  mockStore.update((db) => {
    const d = db.documents.find((x) => x.id === documentId);
    if (d) Object.assign(d, { status, ...extra });
  });

const assertEditable = (documentId: string) => {
  const doc = mockStore.get().documents.find((d) => d.id === documentId);
  if (!doc) throw notFound('เอกสาร', documentId);
  if (!EDITABLE_STATUSES.includes(doc.status)) throw new Error(`เอกสารสถานะ ${doc.status} ไม่สามารถแก้ไขได้`);
  return doc;
};

export const reviewService = {
  async listQueue(): Promise<PoDocument[]> {
    if (!USE_MOCK) return unwrap(http.get('/review/queue'));
    await delay();
    return mockStore
      .get()
      .documents.filter((d) => REVIEW_QUEUE_STATUSES.includes(d.status))
      .sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
  },

  async getReviewData(documentId: string): Promise<ReviewData> {
    if (!USE_MOCK) return unwrap(http.get(`/review/${documentId}`));
    await delay(250);
    const db = mockStore.get();
    const document = db.documents.find((d) => d.id === documentId);
    if (!document) throw notFound('เอกสาร', documentId);
    return { document, salesOrder: db.salesOrders.find((s) => s.documentId === documentId), context: buildContext() };
  },

  async getSalesOrderByDocument(documentId: string): Promise<SalesOrder> {
    if (!USE_MOCK) return unwrap(http.get(`/review/${documentId}/sales-order`));
    await delay(200);
    const so = mockStore.get().salesOrders.find((s) => s.documentId === documentId);
    if (!so) throw notFound('Sales Order ของเอกสาร', documentId);
    return so;
  },

  /** Save Draft — บันทึก Audit Log ราย field ที่เปลี่ยน */
  async saveDraft(so: SalesOrder): Promise<SalesOrder> {
    if (!USE_MOCK) return unwrap(http.put(`/review/${so.documentId}`, so));
    await delay();
    assertEditable(so.documentId);
    const before = mockStore.get().salesOrders.find((s) => s.id === so.id);
    if (!before) throw notFound('Sales Order', so.id);
    const saved = withTotals({ ...so, status: 'DRAFT', updatedAt: new Date().toISOString() });
    const changes = diffSalesOrder(before, saved);
    writeSo(saved);
    changes.forEach((c) => addAudit({ action: 'EDIT', documentId: so.documentId, fieldName: c.fieldName, oldValue: c.oldValue, newValue: c.newValue, result: 'SUCCESS' }));
    if (!changes.length) addAudit({ action: 'EDIT', documentId: so.documentId, result: 'SUCCESS', remark: 'Save Draft (ไม่มีการเปลี่ยนแปลง)' });
    return saved;
  },

  /** Validate — ตรวจ 8 หัวข้อ เก็บผลล่าสุดไว้กับ SO และบันทึก Audit Log */
  async validate(so: SalesOrder): Promise<ValidationResult[]> {
    if (!USE_MOCK) return unwrap(http.post(`/review/${so.documentId}/validate`, so));
    await delay(350);
    const results = validateSalesOrder(withTotals(so), buildContext());
    const errors = results.filter((r) => r.level === 'ERROR').length;
    const warnings = results.filter((r) => r.level === 'WARNING').length;
    mockStore.update((db) => {
      const s = db.salesOrders.find((x) => x.id === so.id);
      if (s) s.lastValidation = { at: new Date().toISOString(), by: currentUsername(), results };
    });
    addAudit({
      action: 'VALIDATE',
      documentId: so.documentId,
      result: errors ? 'FAILED' : warnings ? 'WARNING' : 'SUCCESS',
      remark: `ERROR ${errors} / WARNING ${warnings}`,
    });
    return results;
  },

  /** Submit for Approval — ห้าม Submit หากมี Validation Error (ตรวจซ้ำฝั่ง Service) */
  async submitForApproval(so: SalesOrder): Promise<SalesOrder> {
    if (!USE_MOCK) return unwrap(http.post(`/review/${so.documentId}/submit`, so));
    assertApprovalMode(true);
    const saved = await this.saveDraft(so);
    const results = await this.validate(saved);
    if (hasValidationError(results)) throw new Error('ไม่สามารถ Submit for Approval ได้ เนื่องจากยังมี Validation Error');
    assertApprovalMode(true);
    const now = new Date().toISOString();
    const submitted: SalesOrder = { ...saved, status: 'PENDING_APPROVAL', updatedAt: now };
    writeSo(submitted);
    setDocStatus(so.documentId, 'PENDING_APPROVAL', { submittedBy: currentUsername(), submittedAt: now, documentTotal: so.originalDocumentTotal, returnReason: undefined, errorMessage: undefined });
    mockStore.update((db) => pushNotification(db, { type: 'WARNING', title: 'มีเอกสารรออนุมัติ', description: `${so.documentId} ส่งโดย ${currentUsername()}`, link: '/approval' }));
    addAudit({ action: 'SUBMIT', documentId: so.documentId, result: 'SUCCESS', remark: `Grand Total ${saved.grandTotal}` });
    return submitted;
  },

  /** Confirm & Post (ใช้เมื่อปิด Approval) — APPROVED แบบอัตโนมัติแล้วเข้า Posting Queue ทันที */
  async confirmAndPost(so: SalesOrder): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/review/${so.documentId}/confirm-and-post`, so));
    assertApprovalMode(false);
    const saved = await this.saveDraft(so);
    const results = await this.validate(saved);
    if (hasValidationError(results)) throw new Error('ไม่สามารถ Confirm & Post ได้ เนื่องจากยังมี Validation Error');
    assertApprovalMode(false);
    assertEditable(so.documentId);
    const username = currentUsername();
    mockStore.update((db) => {
      const d = db.documents.find((x) => x.id === so.documentId);
      if (d) Object.assign(d, { submittedBy: username, submittedAt: new Date().toISOString(), documentTotal: so.originalDocumentTotal });
      approveAndEnqueue(db, so.documentId, 'AUTO', username, 'Confirm & Post ระหว่างปิด Approval');
    });
  },

  async reject(documentId: string, reason: string): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/review/${documentId}/reject`, { reason }));
    await delay();
    assertEditable(documentId);
    setDocStatus(documentId, 'REJECTED', { rejectReason: reason });
    mockStore.update((db) => {
      const s = db.salesOrders.find((x) => x.documentId === documentId);
      if (s) s.status = 'CANCELLED';
    });
    addAudit({ action: 'REJECT', documentId, result: 'SUCCESS', remark: reason });
  },
};
