import { useState } from 'react';
import { App, Flex, Switch, Typography } from 'antd';
import { useMutation } from '@tanstack/react-query';
import { ConfirmDialog } from './ConfirmDialog';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';
import { settingsService } from '@/services/settings.service';
import { formatDateTime } from '@/utils/format';

/** สวิตช์เปิด/ปิดขั้นตอน Approval — แสดงเฉพาะ Admin ต้องยืนยันพร้อมเหตุผล */
export const ApprovalToggle = ({ align = 'flex-end' }: { align?: 'flex-start' | 'flex-end' }) => {
  const { message } = App.useApp();
  const { approvalEnabled, approvalChangedBy, approvalChangedAt } = useApprovalConfig();
  /** ค่าที่กำลังขอเปลี่ยน — เก็บไว้ตอนเปิดกล่องยืนยัน เพื่อไม่ให้ข้อความสลับหลังบันทึก */
  const [target, setTarget] = useState(false);
  const [open, setOpen] = useState(false);

  const toggle = useMutation({
    mutationFn: (reason: string) => settingsService.setApprovalEnabled(target, reason),
    onSuccess: () => {
      setOpen(false);
      message.success(target ? 'เปิดขั้นตอน Approval แล้ว' : 'ปิดขั้นตอน Approval แล้ว');
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'เปลี่ยนค่าไม่สำเร็จ'),
  });

  return (
    <>
      <Flex vertical align={align}>
        <Flex align="center" gap={8}>
          <Typography.Text strong>Enable Approval</Typography.Text>
          <Switch
            checked={approvalEnabled}
            checkedChildren="เปิด"
            unCheckedChildren="ปิด"
            aria-label="Enable Approval"
            onChange={(v) => {
              setTarget(v);
              setOpen(true);
            }}
          />
        </Flex>
        {approvalChangedBy && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            เปลี่ยนล่าสุดโดย {approvalChangedBy} · {formatDateTime(approvalChangedAt)}
          </Typography.Text>
        )}
      </Flex>
      <ConfirmDialog
        open={open}
        title={target ? 'เปิดขั้นตอน Approval?' : 'ปิดขั้นตอน Approval?'}
        content={
          target
            ? 'เอกสารที่ Submit หลังจากนี้ต้องผ่านผู้อนุมัติตามปกติ เอกสารที่เข้า Posting Queue ไปแล้วไม่ต้องย้อนกลับมาอนุมัติ'
            : 'เอกสารใหม่จะถูกส่งสร้าง SO ทันทีโดยไม่ผ่านผู้อนุมัติ ส่วนเอกสารที่รออนุมัติอยู่ตอนนี้ยังต้องอนุมัติตามปกติ'
        }
        confirmText={target ? 'เปิด Approval' : 'ปิด Approval'}
        danger={!target}
        requireReason
        reasonLabel="เหตุผลที่เปลี่ยน"
        loading={toggle.isPending}
        onCancel={() => setOpen(false)}
        onConfirm={(reason) => toggle.mutate(reason ?? '')}
      />
    </>
  );
};
