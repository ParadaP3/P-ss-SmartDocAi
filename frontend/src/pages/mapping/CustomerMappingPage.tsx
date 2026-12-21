import { useMemo, useState } from 'react';
import { App, Button, Form, Input, Modal, Select, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Plus, RotateCw } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type { CustomerMapping, CustomerMappingRequest, MappingStatus } from '@/types';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { customerService } from '@/services/customer.service';
import { formatDateTime } from '@/utils/format';
import { RowActions } from './RowActions';
import { errorText, MAPPING_STATUS_OPTIONS, MappingHistoryModal, MappingStatusTag, savedText } from './shared';

interface EditorProps {
  /** null = เพิ่มรายการใหม่ */
  editRow: CustomerMapping | null;
  saving: boolean;
  onSave: (req: CustomerMappingRequest) => void;
  onCancel: () => void;
}

/** ฟอร์มเพิ่ม/แก้ไข — mount ใหม่ทุกครั้งที่เปิด เพื่อไม่ให้ค่าจากการเปิดครั้งก่อนค้าง */
const CustomerMappingEditor = ({ editRow, saving, onSave, onCancel }: EditorProps) => {
  const [form] = Form.useForm<CustomerMappingRequest>();
  const { data: customers = [], isLoading: customersLoading } = useQuery({ queryKey: ['customers'], queryFn: () => customerService.listCustomers() });

  return (
    <Modal
      open
      title={editRow ? `Edit Mapping · ${editRow.id}` : 'Add Customer Mapping'}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      onCancel={onCancel}
      onOk={() => form.submit()}
    >
      <Form<CustomerMappingRequest>
        form={form}
        layout="vertical"
        initialValues={editRow ? { ...editRow, sapCardCode: editRow.sapCardCode || undefined } : { customerTaxId: '' }}
        onFinish={onSave}
      >
        <Form.Item name="customerNameFromDocument" label="Customer Name from Document" tooltip="ชื่อลูกค้าตามที่ปรากฏในเอกสาร PO" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุชื่อลูกค้า' }]}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="customerTaxId" label="Customer Tax ID" rules={[{ pattern: /^\d{13}$/, message: 'เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก' }]}>
          <Input maxLength={13} inputMode="numeric" />
        </Form.Item>
        <Form.Item name="sapCardCode" label="SAP Business Partner" rules={[{ required: true, message: 'กรุณาเลือก SAP Business Partner' }]}>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            loading={customersLoading}
            placeholder="ค้นหา CardCode, ชื่อ หรือ Tax ID"
            options={customers.map((c) => ({ value: c.cardCode, label: `${c.cardCode} — ${c.cardName} (${c.taxId})` }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

/** SCREEN 08 — Customer Mapping */
const CustomerMappingPage = () => {
  const { message } = App.useApp();
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<SearchFilterValues>({ search: params.get('search') || undefined });
  const [editing, setEditing] = useState<CustomerMapping | 'new' | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);

  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['customer-mappings'], queryFn: customerService.listMappings });

  const save = useMutation({
    mutationFn: (v: { req: CustomerMappingRequest; id?: string }) => customerService.saveMapping(v.req, v.id),
    onSuccess: (r) => {
      setEditing(null);
      message.success(savedText('บันทึก Customer Mapping แล้ว', r.completedDocuments));
    },
    onError: (e) => message.error(errorText(e, 'บันทึกไม่สำเร็จ')),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => customerService.setMappingActive(v.id, v.active),
    onSuccess: (r, v) => message.success(savedText(`${v.active ? 'เปิด' : 'ปิด'}ใช้งาน ${v.id} แล้ว`, r.completedDocuments)),
    onError: (e) => message.error(errorText(e, 'เปลี่ยนสถานะไม่สำเร็จ')),
  });

  const rows = useMemo(() => {
    const s = filters.search?.trim().toLowerCase();
    return data.filter(
      (m) =>
        (!filters.status || m.status === filters.status) &&
        (!s || [m.id, m.customerNameFromDocument, m.customerTaxId, m.sapCardCode, m.sapCardName].some((v) => v.toLowerCase().includes(s))),
    );
  }, [data, filters]);

  const columns: ColumnsType<CustomerMapping> = [
    { title: 'Customer Name from Document', dataIndex: 'customerNameFromDocument', sorter: (a, b) => a.customerNameFromDocument.localeCompare(b.customerNameFromDocument), render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
    { title: 'Customer Tax ID', dataIndex: 'customerTaxId', render: (v: string) => v || '-' },
    { title: 'SAP CardCode', dataIndex: 'sapCardCode', sorter: (a, b) => a.sapCardCode.localeCompare(b.sapCardCode), render: (v: string) => v || <Typography.Text type="warning">ยังไม่จับคู่</Typography.Text> },
    { title: 'SAP CardName', dataIndex: 'sapCardName', render: (v: string) => v || '-' },
    { title: 'Mapping Status', dataIndex: 'status', render: (v: MappingStatus) => <MappingStatusTag status={v} /> },
    { title: 'Updated By', dataIndex: 'updatedBy' },
    { title: 'Updated Date', dataIndex: 'updatedAt', defaultSortOrder: 'descend', sorter: (a, b) => a.updatedAt.localeCompare(b.updatedAt), render: (v: string) => formatDateTime(v) },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          id={r.id}
          status={r.status}
          busy={toggle.isPending && toggle.variables.id === r.id}
          onEdit={() => setEditing(r)}
          onHistory={() => setHistoryId(r.id)}
          onToggle={(active) => toggle.mutate({ id: r.id, active })}
        />
      ),
    },
  ];

  const editRow = editing === 'new' ? null : editing;

  return (
    <>
      <PageHeader
        title="Customer Mapping"
        subtitle="จับคู่ชื่อลูกค้าในเอกสาร PO กับ SAP Business Partner"
        extra={<Button type="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add Mapping</Button>}
      />
      <DataTable<CustomerMapping>
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่พบ Customer Mapping"
        toolbar={
          <SearchFilter
            values={filters}
            onChange={setFilters}
            searchPlaceholder="ค้นหาชื่อ, Tax ID, CardCode"
            selects={[{ key: 'status', placeholder: 'สถานะทั้งหมด', options: MAPPING_STATUS_OPTIONS }]}
          />
        }
        actions={<Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>}
      />

      {editing && (
        <CustomerMappingEditor editRow={editRow} saving={save.isPending} onSave={(req) => save.mutate({ req, id: editRow?.id })} onCancel={() => setEditing(null)} />
      )}

      <MappingHistoryModal mappingId={historyId} load={customerService.listMappingHistory} onClose={() => setHistoryId(null)} />
    </>
  );
};

export default CustomerMappingPage;
