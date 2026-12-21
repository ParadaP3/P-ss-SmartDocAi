import { useState, type ReactNode } from 'react';
import { Alert, App, Button, Card, Divider, Flex, Form, Input, InputNumber, Select, Switch, Tabs, Typography } from 'antd';
import { Lock, Save } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { AppSettings, Role } from '@/types';
import { ApprovalToggle } from '@/components/ApprovalToggle';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { PageHeader } from '@/components/PageHeader';
import { ROLE_LABEL } from '@/constants/roles';
import { VAT_GROUPS, WAREHOUSES } from '@/constants/sap';
import { EDITABLE_SETTINGS, settingsService, type SettingsSection } from '@/services/settings.service';

const required = [{ required: true, message: 'กรุณาระบุค่า' }];
const opts = (values: string[]) => values.map((value) => ({ value, label: value }));
const APPROVER_OPTIONS = (['APPROVER', 'ADMIN'] satisfies Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }));

/** Secret แสดงแบบ Masked เท่านั้น ไม่มีช่องให้กรอกหรือเปิดดู เพราะ Frontend ต้องไม่ถือค่าจริง */
const SecretField = ({ label, masked }: { label: string; masked: string }) => (
  <Form.Item label={label} extra="ค่าจริงเก็บและแก้ไขที่ Backend เท่านั้น">
    <Input value={masked} disabled prefix={<Lock size={14} />} aria-label={`${label} (masked)`} />
  </Form.Item>
);

const SectionForm = ({ section, values, children }: { section: SettingsSection; values: object; children: ReactNode }) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [dirty, setDirty] = useState(false);
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) => settingsService.updateSection(section, v),
    onSuccess: () => {
      setDirty(false);
      message.success('บันทึกการตั้งค่าแล้ว');
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'),
  });
  return (
    <Form name={`settings-${section}`} form={form} layout="vertical" initialValues={values} onValuesChange={() => setDirty(true)} onFinish={(v) => save.mutate(v)} style={{ maxWidth: 560 }}>
      {children}
      <Flex gap={8} style={{ marginTop: 8 }}>
        <Button type="primary" htmlType="submit" icon={<Save size={16} />} disabled={!dirty} loading={save.isPending}>บันทึก</Button>
        <Button
          disabled={!dirty || save.isPending}
          onClick={() => {
            form.resetFields();
            setDirty(false);
          }}
        >
          ยกเลิก
        </Button>
      </Flex>
    </Form>
  );
};

/** SCREEN 13 — Settings (ค่าจำลองทั้งหมด) */
const SettingsPage = () => {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['settings'], queryFn: settingsService.get });

  if (isLoading) return <LoadingState height="60vh" />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  // key ตามค่าที่บันทึกไว้ → ฟอร์มโหลดค่าใหม่เมื่อค่าถูกเปลี่ยนจากที่อื่น แต่ไม่รีเซ็ตเมื่อข้อมูลส่วนอื่นอัปเดต
  const form = <S extends SettingsSection>(section: S, children: (label: (typeof EDITABLE_SETTINGS)[S], values: AppSettings[S]) => ReactNode) => (
    <SectionForm key={JSON.stringify(data[section])} section={section} values={data[section]}>
      {children(EDITABLE_SETTINGS[section], data[section])}
    </SectionForm>
  );

  const tabs = [
    {
      key: 'general',
      label: 'General Settings',
      children: form('general', (l) => (
        <>
          <Form.Item name="companyName" label={l.companyName} rules={required}><Input maxLength={100} /></Form.Item>
          <Form.Item name="defaultLanguage" label={l.defaultLanguage} extra="หน้าเว็บยังแสดงภาษาไทยเป็นหลักทุกหน้า">
            <Select options={[{ value: 'th', label: 'ไทย' }, { value: 'en', label: 'English' }]} />
          </Form.Item>
          <Form.Item name="timezone" label={l.timezone}><Select options={opts(['Asia/Bangkok', 'UTC'])} /></Form.Item>
        </>
      )),
    },
    {
      key: 'sap',
      label: 'SAP Connection',
      children: form('sap', (l, s) => (
        <>
          <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="ห้ามใส่ข้อมูลเชื่อมต่อ SAP จริง" description="หน้านี้ใช้ค่าจำลองและเก็บใน LocalStorage ของเบราว์เซอร์ ไม่ได้เชื่อมต่อ SAP" />
          <Form.Item name="serviceLayerUrl" label={l.serviceLayerUrl} rules={[...required, { pattern: /^https?:\/\/\S+$/, message: 'ต้องขึ้นต้นด้วย http:// หรือ https://' }]}><Input /></Form.Item>
          <Form.Item name="companyDatabase" label={l.companyDatabase} rules={required}><Input maxLength={50} /></Form.Item>
          <Form.Item name="username" label={l.username} rules={required}><Input maxLength={50} autoComplete="off" /></Form.Item>
          <SecretField label="SAP Password" masked={s.passwordMasked} />
        </>
      )),
    },
    {
      key: 'ai',
      label: 'AI Configuration',
      children: form('ai', (l, s) => (
        <>
          <Form.Item name="provider" label={l.provider} rules={required}><Input maxLength={50} /></Form.Item>
          <Form.Item name="model" label={l.model} rules={required}><Input maxLength={50} /></Form.Item>
          <Form.Item name="confidenceThreshold" label={l.confidenceThreshold} extra="เอกสารที่ AI มั่นใจต่ำกว่านี้จะแสดงเป็นสีส้มในรายการ SO Review" rules={required}>
            <InputNumber min={0} max={100} suffix="%" style={{ width: 160 }} />
          </Form.Item>
          <SecretField label="AI API Key" masked={s.apiKeyMasked} />
        </>
      )),
    },
    {
      key: 'document',
      label: 'Document Settings',
      children: form('document', (l) => (
        <>
          <Form.Item name="maxFileSizeMb" label={l.maxFileSizeMb} extra="สูงสุด 20 MB ต่อไฟล์ มีผลกับหน้า Upload Document ทันที" rules={required}>
            <InputNumber min={1} max={20} precision={0} suffix="MB" style={{ width: 160 }} />
          </Form.Item>
          <Form.Item name="allowedFileTypes" label={l.allowedFileTypes} rules={[{ required: true, type: 'array', min: 1, message: 'เลือกอย่างน้อย 1 ชนิด' }]}>
            <Select mode="multiple" options={opts(['PDF', 'JPG', 'JPEG', 'PNG'])} />
          </Form.Item>
          <Form.Item name="defaultWarehouse" label={l.defaultWarehouse} extra="ใช้กับรายการสินค้าที่เพิ่มใหม่ใน SO Review">
            <Select options={WAREHOUSES.map((w) => ({ value: w.code, label: `${w.code} — ${w.name}` }))} />
          </Form.Item>
          <Form.Item name="defaultVatGroup" label={l.defaultVatGroup} extra="ใช้กับรายการสินค้าที่เพิ่มใหม่ใน SO Review">
            <Select options={VAT_GROUPS.map((v) => ({ value: v.code, label: `${v.code} — ${v.name}` }))} />
          </Form.Item>
        </>
      )),
    },
    {
      key: 'approval',
      label: 'Approval Rules',
      children: (
        <>
          <ApprovalToggle align="flex-start" />
          <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0', maxWidth: 560 }}>
            เป็นค่าเดียวกับสวิตช์ใน Approval Center เมื่อปิด เอกสารใหม่ที่ผ่าน Validation จะถูกส่งเข้า Posting Queue โดยไม่ผ่านผู้อนุมัติ
          </Typography.Paragraph>
          <Divider />
          {form('approval', (l) => (
            <Form.Item
              name="approverRoles"
              label={l.approverRoles}
              extra="Role ที่กด Approve, Reject และ Return for Correction ได้"
              rules={[{ required: true, type: 'array', min: 1, message: 'เลือกอย่างน้อย 1 Role' }]}
            >
              <Select mode="multiple" options={APPROVER_OPTIONS} />
            </Form.Item>
          ))}
        </>
      ),
    },
    {
      key: 'retry',
      label: 'Retry Policy',
      children: form('retry', (l) => (
        <>
          <Form.Item name="maxRetryCount" label={l.maxRetryCount} extra="งานที่ Retry ครบจำนวนนี้จะกด Retry ไม่ได้ มีผลกับทุกงานทันที (0 = ห้าม Retry)" rules={required}>
            <InputNumber min={0} max={10} precision={0} suffix="ครั้ง" style={{ width: 160 }} />
          </Form.Item>
          <Form.Item name="retryIntervalSec" label={l.retryIntervalSec} extra="เตรียมไว้สำหรับ Backend ระบบจำลองยังไม่ Retry อัตโนมัติ" rules={required}>
            <InputNumber min={10} max={3600} precision={0} suffix="วินาที" style={{ width: 160 }} />
          </Form.Item>
        </>
      )),
    },
    {
      key: 'notification',
      label: 'Notification Settings',
      children: form('notification', (l) => (
        <>
          <Form.Item name="notifyOnError" label={l.notifyOnError} valuePropName="checked" extra="แจ้งเตือนเมื่อประมวลผลหรือส่ง SAP ไม่สำเร็จ"><Switch /></Form.Item>
          <Form.Item name="notifyOnPendingApproval" label={l.notifyOnPendingApproval} valuePropName="checked" extra="แจ้งเตือนเมื่อมีเอกสารส่งเข้ามารออนุมัติ"><Switch /></Form.Item>
          <Form.Item name="emailEnabled" label={l.emailEnabled} valuePropName="checked" extra="ระบบจำลองไม่ส่งอีเมลจริง"><Switch /></Form.Item>
        </>
      )),
    },
  ];

  return (
    <>
      <PageHeader title="Settings" subtitle="ตั้งค่าระบบ (ค่าจำลองทั้งหมด)" />
      <Card>
        <Tabs items={tabs} />
      </Card>
    </>
  );
};

export default SettingsPage;
