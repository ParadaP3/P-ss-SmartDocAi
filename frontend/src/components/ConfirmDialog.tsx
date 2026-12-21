import { useEffect, useState, type ReactNode } from 'react';
import { Flex, Form, Input, Modal, Typography } from 'antd';
import { AlertTriangle, HelpCircle } from 'lucide-react';

interface Props {
  open: boolean;
  title: string;
  content?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  /** แสดงช่องระบุเหตุผล */
  requireReason?: boolean;
  /** แสดงช่องหมายเหตุแบบไม่บังคับกรอก */
  optionalReason?: boolean;
  reasonLabel?: string;
  loading?: boolean;
  onConfirm: (reason?: string) => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog = ({
  open,
  title,
  content,
  confirmText = 'ยืนยัน',
  cancelText = 'ยกเลิก',
  danger,
  requireReason,
  optionalReason,
  reasonLabel = 'เหตุผล',
  loading,
  onConfirm,
  onCancel,
}: Props) => {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setTouched(false);
    }
  }, [open]);

  const invalid = requireReason && !reason.trim();

  return (
    <Modal
      open={open}
      title={
        <Flex align="center" gap={10}>
          {danger ? <AlertTriangle size={20} color="#DC2626" /> : <HelpCircle size={20} color="#1E3A5F" />}
          {title}
        </Flex>
      }
      okText={confirmText}
      cancelText={cancelText}
      okButtonProps={{ danger, loading }}
      onCancel={onCancel}
      onOk={() => {
        setTouched(true);
        if (invalid) return;
        void onConfirm(reason.trim() || undefined);
      }}
      destroyOnHidden
    >
      {content && <Typography.Paragraph style={{ marginBottom: requireReason || optionalReason ? 16 : 0 }}>{content}</Typography.Paragraph>}
      {(requireReason || optionalReason) && (
        <Form layout="vertical">
          <Form.Item label={reasonLabel} required={requireReason} validateStatus={touched && invalid ? 'error' : ''} help={touched && invalid ? 'กรุณาระบุเหตุผล' : undefined}>
            <Input.TextArea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} showCount />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
};
