import { useMemo, useState } from 'react';
import { Alert, App, Badge, Button, Flex, Modal, Popconfirm, Select, Space, Tabs, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AlertCircle, RotateCw, ScrollText, SearchCheck } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { JobStatus, JobType, PostingOutcome, ProcessingJobRow } from '@/types';
import { DataTable } from '@/components/DataTable';
import { JobLogs } from '@/components/JobLogs';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { USE_MOCK } from '@/services/config';
import { processingService } from '@/services/processing.service';
import { formatDateTime } from '@/utils/format';

type TabKey = 'queue' | 'ai' | 'posting' | 'failed';

const JOB_TYPE_LABEL: Record<JobType, string> = {
  DOCUMENT_QUEUE: 'Document Queue',
  AI_EXTRACTION: 'AI Extraction',
  MASTER_DATA_MAPPING: 'Master Data Mapping',
  VALIDATION: 'Validation',
  SAP_POSTING: 'SAP Posting',
};

const STATUS_COLOR: Record<JobStatus, string> = {
  QUEUED: 'default',
  RUNNING: 'processing',
  COMPLETED: 'success',
  FAILED: 'error',
  RETRY_WAIT: 'orange',
  POSTING_UNKNOWN: 'gold',
  CANCELLED: 'default',
};

/** ป้ายที่ไม่ใช่ชื่อสถานะตรง ๆ */
const STATUS_LABEL: Partial<Record<JobStatus, string>> = { CANCELLED: 'ยกเลิกแล้ว' };

/** งานของเอกสารที่ยกเลิกแล้วยังแสดงในตาราง แต่ไม่นับในตัวเลขของแท็บ (ไม่ใช่งานที่รออยู่และไม่ใช่งานล้มเหลว) */
const isCounted = (j: ProcessingJobRow) => j.status !== 'CANCELLED';

const TABS: { key: TabKey; label: string; match: (j: ProcessingJobRow) => boolean }[] = [
  { key: 'queue', label: 'Document Queue', match: (j) => j.jobType === 'DOCUMENT_QUEUE' },
  { key: 'ai', label: 'AI Processing', match: (j) => ['AI_EXTRACTION', 'MASTER_DATA_MAPPING', 'VALIDATION'].includes(j.jobType) },
  { key: 'posting', label: 'SAP Posting Queue', match: (j) => j.jobType === 'SAP_POSTING' },
  { key: 'failed', label: 'Failed Jobs', match: (j) => ['FAILED', 'POSTING_UNKNOWN', 'RETRY_WAIT'].includes(j.status) },
];

const OUTCOMES: { value: PostingOutcome; label: string }[] = [
  { value: 'COMPLETED', label: 'สำเร็จ (COMPLETED)' },
  { value: 'ERROR', label: 'ล้มเหลว (ERROR)' },
  { value: 'POSTING_UNKNOWN', label: 'Timeout (POSTING_UNKNOWN)' },
];

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** SCREEN 10 — Processing Monitor */
const ProcessingMonitorPage = () => {
  const { message } = App.useApp();
  const [tab, setTab] = useState<TabKey>('queue');
  const [filters, setFilters] = useState<SearchFilterValues>({});
  const [detail, setDetail] = useState<{ id: string; view: 'error' | 'log' } | null>(null);
  const [verifyId, setVerifyId] = useState<string | null>(null);

  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['jobs'], queryFn: processingService.listJobs });
  const { data: outcome } = useQuery({ queryKey: ['posting-outcome'], queryFn: processingService.getPostingOutcome, enabled: USE_MOCK });

  const retry = useMutation({
    mutationFn: (id: string) => processingService.retry(id),
    onSuccess: (_, id) => message.success(`ส่ง ${id} กลับเข้าคิวแล้ว`),
    onError: (e) => message.error(errorText(e, 'Retry ไม่สำเร็จ')),
  });
  const verify = useMutation({
    mutationFn: (v: { id: string; found: boolean }) => processingService.verifyPosting(v.id, v.found),
    onSuccess: (_, v) => {
      setVerifyId(null);
      message.success(v.found ? 'บันทึกแล้ว: พบ SO ใน SAP เอกสารเปลี่ยนเป็น COMPLETED' : 'บันทึกแล้ว: ไม่พบ SO ใน SAP');
    },
    onError: (e) => message.error(errorText(e, 'บันทึกผลไม่สำเร็จ')),
  });

  const rows = useMemo(() => {
    const s = filters.search?.trim().toLowerCase();
    const match = TABS.find((t) => t.key === tab)!.match;
    return data.filter((j) => match(j) && (!s || [j.id, j.documentId, j.errorMessage].some((v) => v?.toLowerCase().includes(s))));
  }, [data, filters.search, tab]);

  // อ่านจากข้อมูลล่าสุดเสมอ เพื่อให้ Log ในกล่องอัปเดตตามงานที่กำลังทำ
  const detailJob = data.find((j) => j.id === detail?.id);
  const verifyJob = data.find((j) => j.id === verifyId);

  const columns: ColumnsType<ProcessingJobRow> = [
    { title: 'Job ID', dataIndex: 'id', fixed: 'left', sorter: (a, b) => a.id.localeCompare(b.id), render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
    { title: 'Document ID', dataIndex: 'documentId', sorter: (a, b) => a.documentId.localeCompare(b.documentId) },
    { title: 'Job Type', dataIndex: 'jobType', render: (v: JobType) => JOB_TYPE_LABEL[v] },
    { title: 'Status', dataIndex: 'status', render: (v: JobStatus) => <Tag color={STATUS_COLOR[v]}>{STATUS_LABEL[v] ?? v}</Tag> },
    { title: 'Retry Count', dataIndex: 'retryCount', align: 'right', render: (v: number, r) => `${v} / ${r.maxRetry}` },
    { title: 'Started At', dataIndex: 'startedAt', sorter: (a, b) => (a.startedAt ?? '').localeCompare(b.startedAt ?? ''), render: (v?: string) => formatDateTime(v) },
    { title: 'Completed At', dataIndex: 'completedAt', render: (v?: string) => formatDateTime(v) },
    { title: 'Error Message', dataIndex: 'errorMessage', width: 280, ellipsis: true, render: (v?: string) => v ?? '-' },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="View Processing Log">
            <Button size="small" icon={<ScrollText size={14} />} aria-label="View Processing Log" onClick={() => setDetail({ id: r.id, view: 'log' })} />
          </Tooltip>
          {r.errorMessage && (
            <Tooltip title="View Error Detail">
              <Button size="small" danger icon={<AlertCircle size={14} />} aria-label="View Error Detail" onClick={() => setDetail({ id: r.id, view: 'error' })} />
            </Tooltip>
          )}
          {r.status === 'POSTING_UNKNOWN' && (
            <Button size="small" type="primary" icon={<SearchCheck size={14} />} onClick={() => setVerifyId(r.id)}>ตรวจสอบผลใน SAP</Button>
          )}
          {(r.status === 'FAILED' || r.status === 'POSTING_UNKNOWN') && (
            <Popconfirm title={`Retry ${r.id}?`} okText="ยืนยัน Retry" cancelText="ยกเลิก" placement="topRight" disabled={!!r.retryBlockedReason} onConfirm={() => retry.mutate(r.id)}>
              <Tooltip title={r.retryBlockedReason} placement="bottomRight">
                <Button size="small" icon={<RotateCw size={14} />} disabled={!!r.retryBlockedReason} loading={retry.isPending && retry.variables === r.id}>Retry</Button>
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Processing Monitor"
        subtitle="ติดตามการประมวลผลเอกสารและการส่งข้อมูลเข้า SAP"
        extra={
          USE_MOCK && (
            <Flex align="center" gap={8} wrap>
              <Typography.Text type="secondary">ผลจำลองการส่ง SAP:</Typography.Text>
              <Select<PostingOutcome> value={outcome} options={OUTCOMES} onChange={processingService.setPostingOutcome} style={{ width: 230 }} aria-label="ผลจำลองการส่ง SAP" />
            </Flex>
          )
        }
      />
      <Tabs
        activeKey={tab}
        onChange={(k) => setTab(k as TabKey)}
        items={TABS.map((t) => ({
          key: t.key,
          label: (
            <Flex align="center" gap={6}>
              {t.label}
              <Badge count={data.filter((j) => isCounted(j) && t.match(j)).length} showZero color={t.key === 'failed' ? '#DC2626' : '#64748B'} size="small" />
            </Flex>
          ),
        }))}
      />
      {(tab === 'posting' || tab === 'failed') && data.some((j) => j.status === 'POSTING_UNKNOWN') && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="มีงานสถานะ POSTING_UNKNOWN" description="ห้าม Retry โดยตรงเพราะอาจสร้าง Sales Order ซ้ำ ต้องตรวจสอบผลใน SAP ก่อน" />
      )}
      <DataTable<ProcessingJobRow>
        key={tab}
        rowKey="id"
        loading={isLoading}
        dataSource={rows}
        columns={columns}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="ไม่มีงานในรายการนี้"
        toolbar={<SearchFilter values={filters} onChange={setFilters} searchPlaceholder="ค้นหา Job ID, Document ID" />}
        actions={<Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรชสถานะ</Button>}
      />

      <Modal
        open={!!detail && !!detailJob}
        onCancel={() => setDetail(null)}
        footer={null}
        destroyOnHidden
        title={detail?.view === 'error' ? `Error Detail · ${detail.id}` : `Processing Log · ${detail?.id}`}
      >
        {detailJob && detail?.view === 'error' && (
          <Alert
            type="error"
            showIcon
            title={detailJob.errorMessage ?? 'ไม่มีข้อผิดพลาดแล้ว'}
            description={`${detailJob.documentId} · ${JOB_TYPE_LABEL[detailJob.jobType]} · Retry ${detailJob.retryCount} ครั้ง · ${formatDateTime(detailJob.completedAt)}`}
          />
        )}
        {detailJob && <JobLogs logs={detail?.view === 'error' ? detailJob.logs.filter((l) => l.level !== 'INFO') : detailJob.logs} />}
      </Modal>

      <Modal
        open={!!verifyJob}
        onCancel={() => setVerifyId(null)}
        title={`ตรวจสอบผลใน SAP · ${verifyJob?.documentId ?? ''}`}
        destroyOnHidden
        footer={
          <Flex justify="flex-end" gap={8} wrap>
            <Button onClick={() => setVerifyId(null)}>ยกเลิก</Button>
            <Button danger loading={verify.isPending && !verify.variables?.found} disabled={verify.isPending} onClick={() => verifyId && verify.mutate({ id: verifyId, found: false })}>ไม่พบ SO ใน SAP</Button>
            <Button type="primary" loading={verify.isPending && verify.variables?.found} disabled={verify.isPending} onClick={() => verifyId && verify.mutate({ id: verifyId, found: true })}>พบ SO แล้ว</Button>
          </Flex>
        }
      >
        <Typography.Paragraph>
          ค้นหา Sales Order ใน SAP ด้วยเลขที่ PO ของลูกค้า แล้วเลือกผลที่พบ (ระบบจำลอง ไม่ได้เชื่อมต่อ SAP จริง)
        </Typography.Paragraph>
        <ul style={{ paddingInlineStart: 20, margin: 0 }}>
          <li>พบ SO แล้ว: เอกสารเปลี่ยนเป็น COMPLETED และแสดงใน SO History</li>
          <li>ไม่พบ SO: งานเปลี่ยนเป็น FAILED และ Retry ได้</li>
        </ul>
      </Modal>
    </>
  );
};

export default ProcessingMonitorPage;
