import { useMemo, useState } from 'react';
import { Button, Card, Flex, Pagination, Segmented, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Download, RotateCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { AuditAction, AuditLog, AuditResult } from '@/types';
import { AuditTimeline } from '@/components/AuditTimeline';
import { DataTable } from '@/components/DataTable';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { AUDIT_ACTION_LABEL, AUDIT_RESULT } from '@/constants/audit';
import { auditService } from '@/services/audit.service';
import { exportCsv } from '@/utils/csv';

const TIMELINE_PAGE = 20;
/** ดึงทั้งหมดในครั้งเดียว เพื่อให้ Export ได้ครบตามตัวกรอง */
const ALL_ROWS = 100_000;

const ACTION_OPTIONS = (Object.keys(AUDIT_ACTION_LABEL) as AuditAction[]).map((value) => ({ value, label: `${value} · ${AUDIT_ACTION_LABEL[value]}` }));
const RESULT_OPTIONS = (Object.keys(AUDIT_RESULT) as AuditResult[]).map((value) => ({ value, label: value }));

const fullTime = (v: string) => dayjs(v).format('DD/MM/YYYY HH:mm:ss');
const uniqueOptions = (vals: (string | undefined)[]) =>
  [...new Set(vals.filter((v): v is string => !!v))].sort().map((value) => ({ value, label: value }));

/** SCREEN 11 — Audit Log */
const AuditLogPage = () => {
  const [filters, setFilterState] = useState<SearchFilterValues>({});
  const [view, setView] = useState<'table' | 'timeline'>('table');
  const [page, setPage] = useState(1);
  const setFilters = (v: SearchFilterValues) => {
    setFilterState(v);
    setPage(1);
  };

  const { data: all } = useQuery({ queryKey: ['audit', 'all'], queryFn: () => auditService.list({ pageSize: ALL_ROWS }) });
  const query = {
    search: filters.search?.trim() || undefined,
    from: filters.from,
    to: filters.to,
    action: filters.action as string | undefined,
    username: filters.username as string | undefined,
    documentId: filters.documentId as string | undefined,
    result: filters.result as AuditResult | undefined,
    pageSize: ALL_ROWS,
  };
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['audit', 'filtered', query],
    queryFn: () => auditService.list(query),
    placeholderData: (prev) => prev,
  });
  const rows = data?.items ?? [];

  const options = useMemo(
    () => ({ users: uniqueOptions(all?.items.map((l) => l.username) ?? []), documents: uniqueOptions(all?.items.map((l) => l.documentId) ?? []) }),
    [all],
  );

  const openDocument = (documentId: string) => {
    setFilters({ documentId });
    setView('timeline');
  };

  const columns: ColumnsType<AuditLog> = [
    { title: 'Date & Time', dataIndex: 'timestamp', defaultSortOrder: 'descend', sorter: (a, b) => a.timestamp.localeCompare(b.timestamp), render: fullTime },
    { title: 'Username', dataIndex: 'username', sorter: (a, b) => a.username.localeCompare(b.username) },
    { title: 'Action', dataIndex: 'action', render: (v: AuditAction) => AUDIT_ACTION_LABEL[v] },
    {
      title: 'Document ID',
      dataIndex: 'documentId',
      render: (v?: string) => (v ? <Typography.Link title={`ดู Timeline ของ ${v}`} onClick={() => openDocument(v)}>{v}</Typography.Link> : '-'),
    },
    { title: 'Field Name', dataIndex: 'fieldName', render: (v?: string) => v ?? '-' },
    { title: 'Old Value', dataIndex: 'oldValue', width: 180, ellipsis: true, render: (v?: string) => v || '-' },
    { title: 'New Value', dataIndex: 'newValue', width: 180, ellipsis: true, render: (v?: string) => v || '-' },
    { title: 'Remark', dataIndex: 'remark', width: 240, ellipsis: true, render: (v?: string) => v || '-' },
    { title: 'Result', dataIndex: 'result', fixed: 'right', render: (v: AuditResult) => <Tag color={AUDIT_RESULT[v].tag}>{v}</Tag> },
  ];

  const onExport = () =>
    exportCsv(
      `audit-log-${dayjs().format('YYYY-MM-DD')}`,
      [
        { title: 'Date & Time', value: (r) => fullTime(r.timestamp) },
        { title: 'Username', value: (r) => r.username },
        { title: 'Action', value: (r) => r.action },
        { title: 'Document ID', value: (r) => r.documentId },
        { title: 'Field Name', value: (r) => r.fieldName },
        { title: 'Old Value', value: (r) => r.oldValue },
        { title: 'New Value', value: (r) => r.newValue },
        { title: 'Result', value: (r) => r.result },
        { title: 'Remark', value: (r) => r.remark },
      ],
      rows,
    );

  const toolbar = (
    <SearchFilter
      values={filters}
      onChange={setFilters}
      searchPlaceholder="ค้นหา field, ค่า, หมายเหตุ"
      dateRange
      selects={[
        { key: 'action', placeholder: 'การทำงานทั้งหมด', options: ACTION_OPTIONS, width: 240 },
        { key: 'username', placeholder: 'ผู้ใช้ทั้งหมด', options: options.users, width: 150 },
        { key: 'documentId', placeholder: 'เอกสารทั้งหมด', options: options.documents, width: 180 },
        { key: 'result', placeholder: 'ผลลัพธ์ทั้งหมด', options: RESULT_OPTIONS, width: 160 },
      ]}
    />
  );
  const actions = (
    <>
      <Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>
      <Button icon={<Download size={16} />} onClick={onExport} disabled={!rows.length}>Export CSV</Button>
    </>
  );

  return (
    <>
      <PageHeader
        title="Audit Log"
        subtitle="ประวัติการอัปโหลด อ่านเอกสาร แก้ไข อนุมัติ และส่งข้อมูลเข้า SAP"
        extra={
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'table', label: 'ตาราง' },
              { value: 'timeline', label: 'Timeline' },
            ]}
          />
        }
      />
      {view === 'table' ? (
        <DataTable<AuditLog>
          rowKey="id"
          loading={isLoading}
          dataSource={rows}
          columns={columns}
          error={error}
          onRetry={() => refetch()}
          emptyTitle="ไม่พบประวัติการทำงาน"
          defaultPageSize={20}
          toolbar={toolbar}
          actions={actions}
        />
      ) : (
        <Card>
          <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 16 }}>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>{toolbar}</div>
            <Flex gap={8} wrap>{actions}</Flex>
          </Flex>
          {isLoading ? (
            <LoadingState height={240} />
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : (
            <>
              <AuditTimeline logs={rows.slice((page - 1) * TIMELINE_PAGE, page * TIMELINE_PAGE)} showDocument={!filters.documentId} emptyText="ไม่พบประวัติการทำงาน" />
              <Pagination current={page} pageSize={TIMELINE_PAGE} total={rows.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage align="end" />
            </>
          )}
        </Card>
      )}
    </>
  );
};

export default AuditLogPage;
