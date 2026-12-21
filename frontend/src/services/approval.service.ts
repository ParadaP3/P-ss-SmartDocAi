import type { ApprovalActionRequest, ApprovalListItem } from '@/types';
import { mockStore } from '@/mocks/store';
import { approveAndEnqueue, contextOf, pushAudit } from '@/mocks/workflow';
import { hasValidationError, validateSalesOrder } from '@/utils/so-validation';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay, notFound } from './mock-utils';
import { loadSession } from './session';

export const approvalService = {
  async listPending(): Promise<ApprovalListItem[]> {
    if (!USE_MOCK) return unwrap(http.get('/approvals/pending'));
    await delay();
    const db = mockStore.get();
    const ctx = contextOf(db);
    return db.documents
      .filter((d) => d.status === 'PENDING_APPROVAL')
      .map((d) => {
        const so = db.salesOrders.find((s) => s.documentId === d.id);
        const results = so ? validateSalesOrder(so, ctx) : [];
        return {
          ...d,
          validation: {
            errors: so ? results.filter((r) => r.level === 'ERROR').length : 1,
            warnings: results.filter((r) => r.level === 'WARNING').length,
          },
        };
      });
  },

  /** Approve → APPROVED → Posting Queue / Reject → REJECTED / Return → NEED_REVIEW (ต้องอนุมัติใหม่) */
  async act(req: ApprovalActionRequest): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/approvals/${req.documentId}`, req));
    await delay();
    const user = loadSession()?.user;
    if (!user || !mockStore.get().settings.approval.approverRoles.includes(user.role)) throw new Error('ไม่มีสิทธิ์อนุมัติเอกสาร');
    const reason = req.reason?.trim();
    if (req.action !== 'APPROVE' && !reason) throw new Error('กรุณาระบุเหตุผล');
    mockStore.update((db) => {
      const d = db.documents.find((x) => x.id === req.documentId);
      const so = db.salesOrders.find((s) => s.documentId === req.documentId);
      if (!d || !so) throw notFound('เอกสาร', req.documentId);
      if (d.status !== 'PENDING_APPROVAL') throw new Error(`เอกสารอยู่สถานะ ${d.status} แล้ว ไม่สามารถดำเนินการได้`);
      if (req.action === 'APPROVE') {
        if (hasValidationError(validateSalesOrder(so, contextOf(db)))) throw new Error('ยังมี Validation Error ไม่สามารถอนุมัติได้ กรุณาส่งกลับแก้ไข');
        approveAndEnqueue(db, d.id, 'MANUAL', user.username, reason);
        return;
      }
      const reject = req.action === 'REJECT';
      d.status = reject ? 'REJECTED' : 'NEED_REVIEW';
      if (reject) d.rejectReason = reason;
      else d.returnReason = reason;
      so.status = reject ? 'CANCELLED' : 'DRAFT';
      pushAudit(db, { username: user.username, action: req.action, documentId: d.id, oldValue: 'PENDING_APPROVAL', newValue: d.status, result: 'SUCCESS', remark: reason });
    });
  },
};
