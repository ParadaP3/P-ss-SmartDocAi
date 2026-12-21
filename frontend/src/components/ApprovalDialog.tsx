import type { ApprovalActionRequest, PoDocument } from '@/types';
import { formatMoney } from '@/utils/format';
import { ConfirmDialog } from './ConfirmDialog';

export type ApprovalAction = ApprovalActionRequest['action'];

interface Props {
  /** null = ปิด */
  action: ApprovalAction | null;
  document: PoDocument;
  loading?: boolean;
  onConfirm: (action: ApprovalAction, reason?: string) => void;
  onCancel: () => void;
}

const CONFIG: Record<ApprovalAction, { title: string; content: string; confirmText: string; reasonLabel: string; danger?: boolean }> = {
  APPROVE: {
    title: 'อนุมัติ Sales Order',
    content: 'เอกสารจะเปลี่ยนเป็น APPROVED และเข้าสู่ Posting Queue (Mock) ทันที หลังอนุมัติจะแก้ไขข้อมูล SO โดยตรงไม่ได้',
    confirmText: 'Approve',
    reasonLabel: 'หมายเหตุ (ไม่บังคับ)',
  },
  REJECT: {
    title: 'ปฏิเสธเอกสาร',
    content: 'เอกสารจะเปลี่ยนเป็น REJECTED และไม่ถูกนำไปสร้าง Sales Order',
    confirmText: 'Reject',
    reasonLabel: 'เหตุผลการปฏิเสธ',
    danger: true,
  },
  RETURN: {
    title: 'ส่งกลับแก้ไข',
    content: 'เอกสารจะกลับไปที่ SO Review (NEED_REVIEW) และต้องส่งขออนุมัติใหม่อีกครั้ง',
    confirmText: 'Return for Correction',
    reasonLabel: 'สิ่งที่ต้องแก้ไข',
  },
};

/** Confirmation Dialog ของ Approval Center: Approve / Reject / Return for Correction */
export const ApprovalDialog = ({ action, document, loading, onConfirm, onCancel }: Props) => {
  const cfg = CONFIG[action ?? 'APPROVE'];
  return (
    <ConfirmDialog
      open={!!action}
      title={`${cfg.title} · ${document.id}`}
      content={
        <>
          {document.customerName ?? '-'} · {document.customerPo ?? '-'} · {formatMoney(document.documentTotal)}
          <br />
          {cfg.content}
        </>
      }
      confirmText={cfg.confirmText}
      danger={cfg.danger}
      requireReason={action !== 'APPROVE'}
      optionalReason={action === 'APPROVE'}
      reasonLabel={cfg.reasonLabel}
      loading={loading}
      onCancel={onCancel}
      onConfirm={(reason) => {
        if (action) onConfirm(action, reason);
      }}
    />
  );
};
