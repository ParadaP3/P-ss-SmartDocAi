import { useState } from 'react';
import { Alert, App, Form, Input, Modal } from 'antd';
import { useAuth } from '@/contexts/AuthContext';

interface FormValues {
  currentPassword: string;
  newPassword: string;
  confirm: string;
}

interface Props {
  open: boolean;
  /** true = รหัสผ่านชั่วคราว ต้องเปลี่ยนก่อนใช้งาน ปิดหน้าต่างไม่ได้ (ออกจากระบบได้) */
  forced?: boolean;
  onClose?: () => void;
}

/** เปลี่ยนรหัสผ่านตัวเอง กฎเดียวกับ Backend: 10 ตัวขึ้นไป มีตัวอักษรและตัวเลข ไม่มี username */
export const ChangePasswordModal = ({ open, forced = false, onClose }: Props) => {
  const [form] = Form.useForm<FormValues>();
  const { user, changePassword, logout } = useAuth();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (v: FormValues) => {
    setSaving(true);
    setError(null);
    try {
      await changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword });
      message.success('เปลี่ยนรหัสผ่านแล้ว');
      form.resetFields();
      onClose?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="เปลี่ยนรหัสผ่าน"
      okText="บันทึก"
      cancelText={forced ? 'ออกจากระบบ' : 'ยกเลิก'}
      confirmLoading={saving}
      closable={!forced}
      maskClosable={false}
      keyboard={!forced}
      onOk={() => form.submit()}
      onCancel={() => (forced ? void logout() : onClose?.())}
      destroyOnHidden
    >
      {forced && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="กรุณาเปลี่ยนรหัสผ่านชั่วคราวก่อนใช้งานระบบ" />}
      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} title={error} />}
      <Form<FormValues> form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        <Form.Item name="currentPassword" label={forced ? 'รหัสผ่านชั่วคราว' : 'รหัสผ่านปัจจุบัน'} rules={[{ required: true, message: 'กรุณากรอกรหัสผ่าน' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="รหัสผ่านใหม่"
          extra="อย่างน้อย 10 ตัวอักษร มีทั้งตัวอักษรและตัวเลข และไม่มีชื่อผู้ใช้อยู่ในรหัสผ่าน"
          rules={[
            { required: true, message: 'กรุณากรอกรหัสผ่านใหม่' },
            { min: 10, message: 'รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร' },
            { max: 128, message: 'รหัสผ่านต้องไม่เกิน 128 ตัวอักษร' },
            {
              validator: (_, v?: string) =>
                !v || (/\p{L}/u.test(v) && /\p{N}/u.test(v)) ? Promise.resolve() : Promise.reject(new Error('รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข')),
            },
            {
              validator: (_, v?: string) =>
                !v || !user || !v.toLowerCase().includes(user.username.toLowerCase())
                  ? Promise.resolve()
                  : Promise.reject(new Error('รหัสผ่านต้องไม่มีชื่อผู้ใช้อยู่ในนั้น')),
            },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="ยืนยันรหัสผ่านใหม่"
          dependencies={['newPassword']}
          rules={[
            { required: true, message: 'กรุณายืนยันรหัสผ่านใหม่' },
            ({ getFieldValue }) => ({
              validator: (_, v?: string) => (!v || v === getFieldValue('newPassword') ? Promise.resolve() : Promise.reject(new Error('รหัสผ่านไม่ตรงกัน'))),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
};
