import { useMemo, useState } from 'react';
import { App, Button, Col, Form, Input, InputNumber, Modal, Row, Select, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Plus, RotateCw } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type { ItemMapping, ItemMappingRequest, MappingStatus } from '@/types';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { UOMS } from '@/constants/sap';
import { customerService } from '@/services/customer.service';
import { itemService } from '@/services/item.service';
import { formatDateTime } from '@/utils/format';
import { RowActions } from './RowActions';
import { errorText, MAPPING_STATUS_OPTIONS, MappingHistoryModal, MappingStatusTag, savedText } from './shared';

interface EditorProps {
  /** null = เพิ่มรายการใหม่ */
  editRow: ItemMapping | null;
  saving: boolean;
  customerOptions: { value: string; label: string }[];
  customersLoading: boolean;
  onSave: (req: ItemMappingRequest) => void;
  onCancel: () => void;
}

/** ฟอร์มเพิ่ม/แก้ไข — mount ใหม่ทุกครั้งที่เปิด เพื่อไม่ให้ค่าจากการเปิดครั้งก่อนค้าง */
const ItemMappingEditor = ({ editRow, saving, customerOptions, customersLoading, onSave, onCancel }: EditorProps) => {
  const [form] = Form.useForm<ItemMappingRequest>();
  const uom = Form.useWatch('uom', form);
  const factor = Form.useWatch('conversionFactor', form);
  const sapItemCode = Form.useWatch('sapItemCode', form);
  const { data: items = [], isLoading: itemsLoading } = useQuery({ queryKey: ['items'], queryFn: () => itemService.listItems() });
  const sapItem = items.find((i) => i.itemCode === sapItemCode);

  return (
    <Modal
      open
      title={editRow ? `Edit Mapping · ${editRow.id}` : 'Add Item Mapping'}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      onCancel={onCancel}
      onOk={() => form.submit()}
    >
      <Form<ItemMappingRequest>
        form={form}
        layout="vertical"
        initialValues={editRow ? { ...editRow, sapItemCode: editRow.sapItemCode || undefined } : { customerItemDescription: '', uom: 'PCS', conversionFactor: 1 }}
        onFinish={onSave}
      >
        <Form.Item name="customerId" label="Customer" rules={[{ required: true, message: 'กรุณาเลือกลูกค้า' }]}>
          <Select showSearch={{ optionFilterProp: 'label' }} loading={customersLoading} placeholder="ค้นหาลูกค้า" options={customerOptions} />
        </Form.Item>
        <Form.Item name="customerItemCode" label="Customer Item Code" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุรหัสสินค้าของลูกค้า' }]}>
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item name="customerItemDescription" label="Customer Item Description">
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="sapItemCode" label="SAP Item" rules={[{ required: true, message: 'กรุณาเลือก SAP Item' }]}>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            loading={itemsLoading}
            placeholder="ค้นหา ItemCode หรือชื่อสินค้า"
            options={items.map((i) => ({ value: i.itemCode, label: `${i.itemCode} — ${i.itemName} (${i.uom})` }))}
          />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="uom" label="UoM" tooltip="หน่วยที่ลูกค้าใช้ในเอกสาร PO" rules={[{ required: true, message: 'กรุณาเลือกหน่วย' }]}>
              <Select options={UOMS.map((u) => ({ value: u, label: u }))} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="conversionFactor" label="Conversion Factor" rules={[{ required: true, type: 'number', min: 0.0001, message: 'ต้องมากกว่า 0' }]}>
              <InputNumber style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        {sapItem && uom && factor > 0 && (
          <Typography.Text type="secondary">1 {uom} ของลูกค้า = {factor} {sapItem.uom} ใน SAP</Typography.Text>
        )}
      </Form>
    </Modal>
  );
};

/** SCREEN 09 — Item Mapping */
const ItemMappingPage = () => {
  const { message } = App.useApp();
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<SearchFilterValues>({ search: params.get('search') || undefined });
  const [editing, setEditing] = useState<ItemMapping | 'new' | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);

  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['item-mappings'], queryFn: () => itemService.listMappings() });
  const { data: customers = [], isLoading: customersLoading } = useQuery({ queryKey: ['customers'], queryFn: () => customerService.listCustomers() });

  const save = useMutation({
    mutationFn: (v: { req: ItemMappingRequest; id?: string }) => itemService.saveMapping(v.req, v.id),
    onSuccess: (r) => {
      setEditing(null);
      message.success(savedText('บันทึก Item Mapping แล้ว', r.completedDocuments));
    },
    onError: (e) => message.error(errorText(e, 'บันทึกไม่สำเร็จ')),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => itemService.setMappingActive(v.id, v.active),
    onSuccess: (r, v) => message.success(savedText(`${v.active ? 'เปิด' : 'ปิด'}ใช้งาน ${v.id} แล้ว`, r.completedDocuments)),
    onError: (e) => message.error(errorText(e, 'เปลี่ยนสถานะไม่สำเร็จ')),
  });

  const rows = useMemo(() => {
    const s = filters.search?.trim().toLowerCase();
    return data.filter(
      (m) =>
        (!filters.customer || m.customerId === filters.customer) &&
        (!filters.status || m.status === filters.status) &&
        (!s || [m.id, m.customerItemCode, m.customerItemDescription, m.sapItemCode, m.sapItemName].some((v) => v.toLowerCase().includes(s))),
    );
  }, [data, filters]);

  const columns: ColumnsType<ItemMapping> = [
    { title: 'Customer', dataIndex: 'customerName', sorter: (a, b) => a.customerName.localeCompare(b.customerName) },
    { title: 'Customer Item Code', dataIndex: 'customerItemCode', sorter: (a, b) => a.customerItemCode.localeCompare(b.customerItemCode), render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
    { title: 'Customer Item Description', dataIndex: 'customerItemDescription', render: (v: string) => v || '-' },
    { title: 'SAP ItemCode', dataIndex: 'sapItemCode', sorter: (a, b) => a.sapItemCode.localeCompare(b.sapItemCode), render: (v: string) => v || <Typography.Text type="warning">ยังไม่จับคู่</Typography.Text> },
    { title: 'SAP ItemName', dataIndex: 'sapItemName', render: (v: string) => v || '-' },
    { title: 'UoM', dataIndex: 'uom' },
    { title: 'Conversion Factor', dataIndex: 'conversionFactor', align: 'right' },
    { title: 'Mapping Status', dataIndex: 'status', render: (v: MappingStatus) => <MappingStatusTag status={v} /> },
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
  const customerOptions = customers.map((c) => ({ value: c.id, label: `${c.cardCode} — ${c.cardName}` }));

  return (
    <>
      <PageHeader
        title="Item Mapping"
        subtitle="จับคู่รหัสสินค้าของลูกค้ากับ SAP ItemCode"
        extra={<Button type="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add Mapping</Button>}
      />
      <DataTable<ItemMapping>
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่พบ Item Mapping"
        toolbar={
          <SearchFilter
            values={filters}
            onChange={setFilters}
            searchPlaceholder="ค้นหารหัสสินค้า, ชื่อสินค้า"
            selects={[
              { key: 'customer', placeholder: 'ลูกค้าทั้งหมด', options: customerOptions, loading: customersLoading, width: 240 },
              { key: 'status', placeholder: 'สถานะทั้งหมด', options: MAPPING_STATUS_OPTIONS },
            ]}
          />
        }
        actions={<Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>}
      />

      {editing && (
        <ItemMappingEditor editRow={editRow} saving={save.isPending} customerOptions={customerOptions} customersLoading={customersLoading} onSave={(req) => save.mutate({ req, id: editRow?.id })} onCancel={() => setEditing(null)} />
      )}

      <MappingHistoryModal mappingId={historyId} load={itemService.listMappingHistory} onClose={() => setHistoryId(null)} />
    </>
  );
};

export default ItemMappingPage;
