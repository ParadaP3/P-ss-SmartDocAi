import { useMemo, useState } from 'react';
import { Alert, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { FileSearch, RotateCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { ApprovalListItem } from '@/types';
import { ApprovalToggle } from '@/components/ApprovalToggle';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { PATHS } from '@/constants/routes';
import { useAuth } from '@/contexts/AuthContext';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';
import { approvalService } from '@/services/approval.service';
import { formatDateTime, formatMoney } from '@/utils/format';

const ValidationTag = ({ v }: { v: ApprovalListItem['validation'] }) => {
  if (v.errors) return <Tag color="error">ERROR {v.errors}</Tag>;
  if (v.warnings) return <Tag color="warning">WARNING {v.warnings}</Tag>;
  return <Tag color="success">PASS</Tag>;
};

/** SCREEN 06 — Approval Center (รายการเอกสารรออนุมัติ) */
const ApprovalCenterPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { approvalEnabled } = useApprovalConfig();
  const [filters, setFilters] = useState<SearchFilterValues>({});
  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['approvals'], queryFn: approvalService.listPending });
  const open = (r: ApprovalListItem) => navigate(`${PATHS.approval}/${r.id}`);

  const rows = useMemo(() => {
    const s = filters.search?.trim().toLowerCase();
    return s ? data.filter((d) => [d.id, d.customerPo, d.customerName, d.submittedBy].some((v) => v?.toLowerCase().includes(s))) : data;
  }, [data, filters.search]);

  const columns: ColumnsType<ApprovalListItem> = [
    { title: 'Document ID', dataIndex: 'id', sorter: (a, b) => a.id.localeCompare(b.id), render: (v: string) => <strong>{v}</strong> },
    { title: 'Customer PO', dataIndex: 'customerPo', render: (v?: string) => v ?? '-' },
    { title: 'Customer Name', dataIndex: 'customerName', render: (v?: string) => v ?? '-' },
    { title: 'Document Total', dataIndex: 'documentTotal', align: 'right', sorter: (a, b) => (a.documentTotal ?? 0) - (b.documentTotal ?? 0), render: (v?: number) => formatMoney(v) },
    { title: 'Submitted By', dataIndex: 'submittedBy', render: (v?: string) => v ?? '-' },
    { title: 'Submitted Date', dataIndex: 'submittedAt', defaultSortOrder: 'ascend', sorter: (a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''), render: (v?: string) => formatDateTime(v) },
    { title: 'Validation Status', dataIndex: 'validation', render: (v: ApprovalListItem['validation']) => <ValidationTag v={v} /> },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, r) => (
        <Button type="primary" size="small" icon={<FileSearch size={14} />} onClick={() => open(r)}>
          เปิดตรวจ
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Approval Center" subtitle="เอกสารที่รออนุมัติก่อนส่งสร้าง Sales Order ใน SAP" extra={user?.role === 'ADMIN' && <ApprovalToggle />} />
      {!approvalEnabled && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="ขณะนี้ปิดขั้นตอน Approval อยู่ เอกสารใหม่จะถูกส่งสร้าง SO โดยไม่ผ่านผู้อนุมัติ"
          description={data.length ? `เอกสาร ${data.length} รายการที่รออนุมัติอยู่ก่อนแล้ว ยังต้องอนุมัติตามปกติ` : undefined}
        />
      )}
      <DataTable<ApprovalListItem>
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่มีเอกสารที่รออนุมัติ"
        toolbar={<SearchFilter values={filters} onChange={setFilters} searchPlaceholder="ค้นหา Document ID, PO, ลูกค้า" />}
        actions={
          <Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>
            รีเฟรช
          </Button>
        }
      />
    </>
  );
};

export default ApprovalCenterPage;
