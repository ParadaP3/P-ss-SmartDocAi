import type { ApprovalActionRequest, PoDocument } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, currentUsername, delay } from './mock-utils';

export const approvalService = {
  async listPending(): Promise<PoDocument[]> {
    if (!USE_MOCK) return unwrap(http.get('/approvals/pending'));
    await delay();
    return mockStore.get().documents.filter((d) => d.status === 'PENDING_APPROVAL');
  },

  /** Approve → APPROVED แล้วเข้าสู่ Mock Posting Queue (Phase 4 จะจำลองผล Posting) */
  async act(req: ApprovalActionRequest): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/approvals/${req.documentId}`, req));
    await delay();
    const now = new Date().toISOString();
    mockStore.update((db) => {
      const d = db.documents.find((x) => x.id === req.documentId);
      const so = db.salesOrders.find((s) => s.documentId === req.documentId);
      if (!d) return;
      if (req.action === 'APPROVE') {
        d.status = 'APPROVED';
        d.approvedBy = currentUsername();
        d.approvedAt = now;
        if (so) {
          so.status = 'APPROVED';
          so.approvedBy = d.approvedBy;
        }
      } else if (req.action === 'REJECT') {
        d.status = 'REJECTED';
        d.rejectReason = req.reason;
      } else {
        d.status = 'NEED_REVIEW';
        if (so) so.status = 'DRAFT';
      }
    });
    addAudit({ action: req.action === 'RETURN' ? 'RETURN' : req.action, documentId: req.documentId, result: 'SUCCESS', remark: req.reason });
  },
};
