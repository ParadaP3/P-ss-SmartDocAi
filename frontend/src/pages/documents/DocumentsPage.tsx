import { lazy, Suspense, useMemo, useState } from 'react';
import { Alert, App, Button, Form, Input, Modal, Popconfirm, Space, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Ban, Download, Eye, FileSearch, RotateCw, Upload } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { DocumentStatus, PoDocument } from '@/types';
import { DataTable } from '@/components/DataTable';
import { LoadingState } from '@/components/LoadingState';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { StatusBadge } from '@/components/StatusBadge';
import { canAccess, PATHS } from '@/constants/routes';
import { ALL_STATUSES, STATUS_CONFIG } from '@/constants/status';
import { useAuth } from '@/contexts/AuthContext';
import { customerService } from '@/services/customer.service';
import { documentService } from '@/services/document.service';
import { REVIEW_QUEUE_STATUSES } from '@/services/review.service';
import { exportCsv } from '@/utils/csv';
import { formatDateTime, formatDuration, formatFileSize } from '@/utils/format';

const DocumentFileViewer = lazy(() => import('@/components/DocumentFileViewer'));

const FILTER_KEYS = ['search', 'status', 'customer', 'from', 'to'] as const;

/** อ่าน/เขียนตัวกรองจาก URL เพื่อให้ Dashboard ลิงก์มาพร้อม filter ได้ */
const useUrlFilters = (): [SearchFilterValues, (v: SearchFilterValues) => void] => {
  const [params, setParams] = useSearchParams();
  const values = useMemo<SearchFilterValues>(() => {
    const status = params.get('status');
    return {
      search: params.get('search') ?? undefined,
      status: status ? status.split(',').filter(Boolean) : undefined,
      customer: params.get('customer') ?? undefined,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
    };
  }, [params]);
  const setValues = (v: SearchFilterValues) => {
    const next = new URLSearchParams();
    FILTER_KEYS.forEach((k) => {
      const val = v[k];
      if (Array.isArray(val) ? val.length : val) next.set(k, Array.isArray(val) ? val.join(',') : val!);
    });
    setParams(next, { replace: true });
  };
  return [values, setValues];
};

/** SCREEN 04 — Documents */
const DocumentsPage = () => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [filters, setFilters] = useUrlFilters();
  const [viewing, setViewing] = useState<PoDocument | null>(null);
  /** แถวที่เปิดกล่องยืนยัน Retry อยู่ — ใช้ซ่อน tooltip ไม่ให้บังปุ่มยืนยัน */
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  /** เอกสารที่เปิดหน้าต่างยืนยันการยกเลิกอยู่ */
  const [cancelling, setCancelling] = useState<PoDocument | null>(null);
  const [cancelForm] = Form.useForm<{ reason: string }>();
  /** Reviewer และ Approver ยกเลิกไม่ได้ จึงไม่แสดงปุ่ม (Backend ตอบ 403 อยู่แล้ว) */
  const canCancel = user?.role === 'SALES' || user?.role === 'ADMIN';
  const canReview = canAccess(user?.role, 'review');
  const canUpload = canAccess(user?.role, 'upload');

  const query = {
    search: filters.search as string | undefined,
    status: filters.status as DocumentStatus[] | undefined,
    customerId: filters.customer as string | undefined,
    from: filters.from as string | undefined,
    to: filters.to as string | undefined,
  };

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['documents', query],
    queryFn: () => documentService.list(query),
  });
  const rows = data?.items ?? [];

  const { data: customers = [], isLoading: customersLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: () => customerService.listCustomers(),
  });

  const retry = useMutation({
    mutationFn: (id: string) => documentService.retry(id),
    onSuccess: (d) => {
      message.success(`ส่ง ${d.id} กลับเข้าคิวประมวลผลแล้ว`);
      // Mock รีเฟรชผ่าน mockStore.subscribe อยู่แล้ว Backend จริงต้องสั่งโหลดรายการใหม่เอง
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'Retry ไม่สำเร็จ'),
  });

  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => documentService.cancel(id, reason),
    onSuccess: (d) => {
      message.success(`ยกเลิก ${d.id} แล้ว (ดูได้จากตัวกรองสถานะ CANCELLED)`);
      setCancelling(null);
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'ยกเลิกเอกสารไม่สำเร็จ'),
  });

  const openCancel = (doc: PoDocument) => {
    cancelForm.resetFields();
    cancel.reset();
    setCancelling(doc);
  };

  const columns: ColumnsType<PoDocument> = [
    {
      title: 'Document ID',
      dataIndex: 'id',
      fixed: 'left',
      width: 140,
      sorter: (a, b) => a.id.localeCompare(b.id),
      render: (v: string) => <Typography.Text strong>{v}</Typography.Text>,
    },
    {
      title: 'File Name',
      dataIndex: 'fileName',
      width: 200,
      ellipsis: true,
      sorter: (a, b) => a.fileName.localeCompare(b.fileName),
    },
    {
      title: 'Customer PO',
      dataIndex: 'customerPo',
      width: 140,
      sorter: (a, b) => (a.customerPo ?? '').localeCompare(b.customerPo ?? ''),
      render: (v?: string) => v ?? '-',
    },
    {
      title: 'Customer Name',
      dataIndex: 'customerName',
      width: 220,
      ellipsis: true,
      sorter: (a, b) => (a.customerName ?? '').localeCompare(b.customerName ?? ''),
      render: (v?: string) => v ?? '-',
    },
    {
      title: 'File Size',
      dataIndex: 'fileSize',
      width: 110,
      align: 'right',
      sorter: (a, b) => a.fileSize - b.fileSize,
      render: (v: number) => formatFileSize(v),
    },
    {
      title: 'Uploaded By',
      dataIndex: 'uploadedBy',
      width: 120,
      sorter: (a, b) => a.uploadedBy.localeCompare(b.uploadedBy),
    },
    {
      title: 'Upload Date',
      dataIndex: 'uploadedAt',
      width: 150,
      defaultSortOrder: 'descend',
      sorter: (a, b) => a.uploadedAt.localeCompare(b.uploadedAt),
      render: (v: string) => formatDateTime(v),
    },
    {
      title: 'Processing Time',
      dataIndex: 'processingTimeSec',
      width: 140,
      sorter: (a, b) => (a.processingTimeSec ?? -1) - (b.processingTimeSec ?? -1),
      render: (v?: number) => formatDuration(v),
    },
    {
      title: 'Document Status',
      dataIndex: 'status',
      width: 170,
      // ตรึงขวาคู่กับ Action เพื่อให้เห็นสถานะเสมอเมื่อตารางต้องเลื่อนแนวนอน
      fixed: 'right',
      sorter: (a, b) => a.status.localeCompare(b.status),
      render: (s: DocumentStatus, r) => (
        <Tooltip title={r.status === 'CANCELLED' ? `ยกเลิกโดย ${r.cancelledBy ?? '-'}: ${r.cancelReason ?? '-'}` : r.errorMessage}>
          <span>
            <StatusBadge status={s} />
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      width: canCancel ? 185 : 150,
      render: (_, r) => {
        const reviewable = REVIEW_QUEUE_STATUSES.includes(r.status);
        const retryBlocked = documentService.retryBlockedReason(r);
        const retryable = !retryBlocked;
        return (
          <Space size={4}>
            <Tooltip title="View Document">
              <Button size="small" icon={<Eye size={14} />} onClick={() => setViewing(r)} aria-label="ดูเอกสาร" />
            </Tooltip>
            {canReview && (
              <Tooltip title={reviewable ? 'Review Document' : 'ตรวจสอบได้เฉพาะสถานะ PENDING_REVIEW, NEED_REVIEW, NEED_MAPPING'}>
                <Button
                  size="small"
                  type={reviewable ? 'primary' : 'default'}
                  icon={<FileSearch size={14} />}
                  disabled={!reviewable}
                  onClick={() => navigate(`${PATHS.review}/${r.id}`)}
                  aria-label="ตรวจสอบเอกสาร"
                />
              </Tooltip>
            )}
            <Popconfirm
              title="Retry Processing"
              description={`ส่ง ${r.id} กลับเข้าคิวประมวลผลใหม่?`}
              okText="Retry"
              cancelText="ยกเลิก"
              disabled={!retryable}
              onOpenChange={(open) => setConfirmingId(open ? r.id : null)}
              onConfirm={() => retry.mutateAsync(r.id)}
            >
              <Tooltip open={confirmingId === r.id ? false : undefined} title={retryBlocked ?? 'Retry Processing'}>
                <Button
                  size="small"
                  icon={<RotateCw size={14} />}
                  disabled={!retryable}
                  loading={retry.isPending && retry.variables === r.id}
                  aria-label="ลองประมวลผลใหม่"
                />
              </Tooltip>
            </Popconfirm>
            {canCancel && (() => {
              const cancelBlocked = documentService.cancelBlockedReason(r, user);
              return (
                <Tooltip title={cancelBlocked ?? 'ยกเลิกเอกสาร'}>
                  <Button
                    size="small"
                    danger
                    icon={<Ban size={14} />}
                    disabled={!!cancelBlocked}
                    onClick={() => openCancel(r)}
                    aria-label="ยกเลิกเอกสาร"
                  />
                </Tooltip>
              );
            })()}
          </Space>
        );
      },
    },
  ];

  const onExport = () => {
    exportCsv(
      `documents-${new Date().toISOString().slice(0, 10)}`,
      [
        { title: 'Document ID', value: (r) => r.id },
        { title: 'File Name', value: (r) => r.fileName },
        { title: 'Customer PO', value: (r) => r.customerPo },
        { title: 'Customer Name', value: (r) => r.customerName },
        { title: 'File Size (bytes)', value: (r) => r.fileSize },
        { title: 'Uploaded By', value: (r) => r.uploadedBy },
        { title: 'Upload Date', value: (r) => formatDateTime(r.uploadedAt) },
        { title: 'Document Status', value: (r) => r.status },
        { title: 'Processing Time (sec)', value: (r) => r.processingTimeSec },
      ],
      rows,
    );
  };

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="รายการเอกสาร PO ทั้งหมดในระบบ พร้อมสถานะการประมวลผล"
        extra={
          canUpload && (
            <Button type="primary" icon={<Upload size={16} />} onClick={() => navigate(PATHS.upload)}>
              Upload Document
            </Button>
          )
        }
      />
      <DataTable<PoDocument>
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่พบเอกสาร"
        emptyDescription="ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
        toolbar={
          <SearchFilter
            values={filters}
            onChange={setFilters}
            searchPlaceholder="ค้นหา Document ID, ไฟล์, PO, ลูกค้า"
            dateRange
            selects={[
              {
                key: 'customer',
                placeholder: 'ลูกค้าทั้งหมด',
                width: 220,
                loading: customersLoading,
                options: customers.map((c) => ({ label: c.cardName, value: c.id })),
              },
              {
                key: 'status',
                placeholder: 'สถานะทั้งหมด',
                multiple: true,
                width: 260,
                options: ALL_STATUSES.map((s) => ({ label: `${s} · ${STATUS_CONFIG[s].labelTh}`, value: s })),
              },
            ]}
          />
        }
        actions={
          <>
            <Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>
              รีเฟรช
            </Button>
            <Button icon={<Download size={16} />} onClick={onExport} disabled={!rows.length}>
              Export CSV
            </Button>
          </>
        }
      />

      <Modal
        open={!!cancelling}
        title={cancelling ? `ยกเลิกเอกสาร ${cancelling.id}` : ''}
        okText="ยืนยันยกเลิก"
        okButtonProps={{ danger: true, loading: cancel.isPending }}
        cancelText="ไม่ยกเลิก"
        cancelButtonProps={{ disabled: cancel.isPending }}
        maskClosable={!cancel.isPending}
        closable={!cancel.isPending}
        onCancel={() => setCancelling(null)}
        onOk={() => cancelForm.submit()}
        destroyOnHidden
      >
        {cancelling && (
          <>
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message={`${cancelling.fileName} · สถานะ ${cancelling.status}`}
              description="เอกสารจะเปลี่ยนเป็น CANCELLED และหยุดประมวลผล ระบบไม่ลบเอกสารหรือไฟล์ ยกเลิกแล้วย้อนกลับไม่ได้ แต่อัปโหลดไฟล์เดิมใหม่ได้"
            />
            <Form form={cancelForm} layout="vertical" onFinish={({ reason }) => cancel.mutate({ id: cancelling.id, reason: reason.trim() })}>
              <Form.Item
                name="reason"
                label="เหตุผลที่ยกเลิก"
                rules={[
                  { required: true, whitespace: true, message: 'กรุณาระบุเหตุผลที่ยกเลิก' },
                  { max: 500, message: 'เหตุผลต้องไม่เกิน 500 ตัวอักษร' },
                ]}
              >
                <Input.TextArea rows={3} maxLength={500} showCount placeholder="เช่น อัปโหลดผิดไฟล์, ลูกค้ายกเลิกใบสั่งซื้อ" autoFocus />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>

      <Modal
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={null}
        width={960}
        destroyOnHidden
        title={viewing ? `${viewing.id} · ${viewing.fileName}` : ''}
      >
        {viewing && (
          <Suspense fallback={<LoadingState height={400} />}>
            {documentService.hasFile(viewing) ? (
              <div style={{ height: '70vh' }}>
                <DocumentFileViewer doc={viewing} />
              </div>
            ) : (
              <Typography.Text type="secondary">ไม่มีไฟล์สำหรับแสดง (ไฟล์อัปโหลดจะแสดงได้ภายในเซสชันที่อัปโหลดเท่านั้น)</Typography.Text>
            )}
          </Suspense>
        )}
      </Modal>
    </>
  );
};

export default DocumentsPage;
