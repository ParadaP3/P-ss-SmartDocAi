import { useMemo, useState } from 'react';
import { Button, Space, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { ClipboardCheck, Download, Eye, FileText, RotateCw, ServerCog } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { SalesOrder } from '@/types';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { StatusBadge } from '@/components/StatusBadge';
import { salesOrderService } from '@/services/sales-order.service';
import { exportCsv } from '@/utils/csv';
import { formatDate, formatDateTime, formatMoney } from '@/utils/format';
import { ApprovedBy } from './ApprovedBy';
import { SalesOrderModal, type SoTab } from './SalesOrderModal';

const ACTIONS: { tab: SoTab; label: string; icon: React.ReactNode }[] = [
  { tab: 'detail', label: 'View SO Detail', icon: <Eye size={14} /> },
  { tab: 'pdf', label: 'View Original PDF', icon: <FileText size={14} /> },
  { tab: 'approval', label: 'View Approval History', icon: <ClipboardCheck size={14} /> },
  { tab: 'posting', label: 'View Posting Result', icon: <ServerCog size={14} /> },
];

/** SCREEN 07 — Sales Order History */
const SalesOrderHistoryPage = () => {
  const [filters, setFilters] = useState<SearchFilterValues>({});
  const [selected, setSelected] = useState<SalesOrder | null>(null);
  const [tab, setTab] = useState<SoTab>('detail');
  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['sales-orders'], queryFn: salesOrderService.listPosted });

  const customers = useMemo(() => {
    const m = new Map(data.map((s) => [s.header.CardCode, s.header.CardName]));
    return [...m].map(([value, label]) => ({ value, label }));
  }, [data]);

  const rows = useMemo(() => {
    const { from, to, customer, approvalType } = filters;
    const s = filters.search?.trim().toLowerCase();
    return data.filter((o) => {
      if (customer && o.header.CardCode !== customer) return false;
      if (approvalType && (o.approvalType ?? 'MANUAL') !== approvalType) return false;
      if (from && dayjs(o.postedAt).isBefore(dayjs(from), 'day')) return false;
      if (to && dayjs(o.postedAt).isAfter(dayjs(to), 'day')) return false;
      return !s || [o.sapDocEntry, o.sapDocNum, o.header.NumAtCard, o.header.CardCode, o.header.CardName, o.documentId].some((v) => String(v ?? '').toLowerCase().includes(s));
    });
  }, [data, filters]);

  const columns: ColumnsType<SalesOrder> = [
    { title: 'SAP DocEntry', dataIndex: 'sapDocEntry', fixed: 'left', sorter: (a, b) => (a.sapDocEntry ?? 0) - (b.sapDocEntry ?? 0) },
    { title: 'SAP DocNum', dataIndex: 'sapDocNum', sorter: (a, b) => (a.sapDocNum ?? 0) - (b.sapDocNum ?? 0), render: (v: number) => <Typography.Text strong>{v}</Typography.Text> },
    { title: 'Customer PO', key: 'po', render: (_, r) => r.header.NumAtCard },
    { title: 'CardCode', key: 'cardCode', sorter: (a, b) => a.header.CardCode.localeCompare(b.header.CardCode), render: (_, r) => r.header.CardCode },
    { title: 'CardName', key: 'cardName', render: (_, r) => r.header.CardName },
    { title: 'Document Date', key: 'docDate', sorter: (a, b) => a.header.DocDate.localeCompare(b.header.DocDate), render: (_, r) => formatDate(r.header.DocDate) },
    { title: 'Delivery Date', key: 'dueDate', sorter: (a, b) => a.header.DocDueDate.localeCompare(b.header.DocDueDate), render: (_, r) => formatDate(r.header.DocDueDate) },
    { title: 'Total Amount', dataIndex: 'grandTotal', align: 'right', sorter: (a, b) => a.grandTotal - b.grandTotal, render: (v: number, r) => formatMoney(v, r.header.DocCurrency) },
    { title: 'Posted Date', dataIndex: 'postedAt', defaultSortOrder: 'descend', sorter: (a, b) => (a.postedAt ?? '').localeCompare(b.postedAt ?? ''), render: (v?: string) => formatDateTime(v) },
    { title: 'Status', key: 'status', render: () => <StatusBadge status="COMPLETED" /> },
    // ตรึงขวาเพื่อให้เห็น Tag "อนุมัติอัตโนมัติ" เสมอเมื่อตารางต้องเลื่อนแนวนอน
    { title: 'Approved By', key: 'approvedBy', fixed: 'right', render: (_, r) => <ApprovedBy so={r} /> },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          {ACTIONS.map((a) => (
            <Tooltip key={a.tab} title={a.label}>
              <Button
                size="small"
                icon={a.icon}
                aria-label={a.label}
                onClick={() => {
                  setTab(a.tab);
                  setSelected(r);
                }}
              />
            </Tooltip>
          ))}
        </Space>
      ),
    },
  ];

  const onExport = () =>
    exportCsv(
      `sales-orders-${dayjs().format('YYYY-MM-DD')}`,
      [
        { title: 'SAP DocEntry', value: (r) => r.sapDocEntry },
        { title: 'SAP DocNum', value: (r) => r.sapDocNum },
        { title: 'Customer PO', value: (r) => r.header.NumAtCard },
        { title: 'CardCode', value: (r) => r.header.CardCode },
        { title: 'CardName', value: (r) => r.header.CardName },
        { title: 'Document Date', value: (r) => formatDate(r.header.DocDate) },
        { title: 'Delivery Date', value: (r) => formatDate(r.header.DocDueDate) },
        { title: 'Total Amount', value: (r) => r.grandTotal },
        { title: 'Approved By', value: (r) => r.approvedBy },
        { title: 'Approval Type', value: (r) => r.approvalType ?? 'MANUAL' },
        { title: 'Confirmed By', value: (r) => r.confirmedBy },
        { title: 'Posted Date', value: (r) => formatDateTime(r.postedAt) },
        { title: 'Status', value: () => 'COMPLETED' },
      ],
      rows,
    );

  return (
    <>
      <PageHeader title="Sales Order History" subtitle="Sales Order ที่สร้างใน SAP สำเร็จแล้ว (Mock)" />
      <DataTable<SalesOrder>
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่พบ Sales Order"
        toolbar={
          <SearchFilter
            values={filters}
            onChange={setFilters}
            searchPlaceholder="ค้นหา DocNum, PO, ลูกค้า"
            dateRange
            selects={[
              { key: 'customer', placeholder: 'ลูกค้าทั้งหมด', options: customers, width: 220 },
              {
                key: 'approvalType',
                placeholder: 'ประเภทการอนุมัติ',
                options: [
                  { value: 'MANUAL', label: 'Manual' },
                  { value: 'AUTO', label: 'Auto (Approval ปิด)' },
                ],
              },
            ]}
          />
        }
        actions={
          <>
            <Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>
            <Button icon={<Download size={16} />} onClick={onExport} disabled={!rows.length}>Export CSV</Button>
          </>
        }
      />
      <SalesOrderModal salesOrder={selected} tab={tab} onTabChange={setTab} onClose={() => setSelected(null)} />
    </>
  );
};

export default SalesOrderHistoryPage;
