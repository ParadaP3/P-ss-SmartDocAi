import { Button, Card, Progress, Table, Typography } from 'antd';
import { FileSearch, RotateCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { PoDocument } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { PATHS } from '@/constants/routes';
import { reviewService } from '@/services/review.service';
import { settingsService } from '@/services/settings.service';
import { formatDateTime, formatMoney } from '@/utils/format';

/** SO Review — รายการเอกสารที่รอตรวจสอบ (เมื่อไม่ได้ระบุ documentId) */
const ReviewQueuePage = () => {
  const navigate = useNavigate();
  const { data = [], isLoading, isError, error, refetch, isFetching } = useQuery({ queryKey: ['review-queue'], queryFn: reviewService.listQueue });
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: settingsService.get });
  const threshold = settings?.ai.confidenceThreshold ?? 85;
  const open = (d: PoDocument) => navigate(`${PATHS.review}/${d.id}`);

  return (
    <>
      <PageHeader
        title="SO Review"
        subtitle="เลือกเอกสารที่รอตรวจสอบเพื่อเปิดหน้าตรวจสอบ Sales Order"
        extra={<Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>}
      />
      {isError ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <Card styles={{ body: { padding: 0 } }}>
          <Table<PoDocument>
            rowKey="id"
            loading={isLoading}
            dataSource={data}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 900 }}
            onRow={(r) => ({ onClick: () => open(r), style: { cursor: 'pointer' } })}
            locale={{ emptyText: <EmptyState title="ไม่มีเอกสารที่รอตรวจสอบ" description="เอกสารสถานะ PENDING_REVIEW, NEED_REVIEW และ NEED_MAPPING จะแสดงที่นี่" /> }}
            columns={[
              {
                title: 'Document ID',
                dataIndex: 'id',
                render: (id: string, r) => (
                  <div>
                    <Typography.Text strong>{id}</Typography.Text>
                    <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{r.fileName}</Typography.Text>
                  </div>
                ),
              },
              { title: 'Customer PO', dataIndex: 'customerPo', render: (v?: string) => v ?? '-' },
              { title: 'Customer Name', dataIndex: 'customerName', ellipsis: true, render: (v?: string) => v ?? '-' },
              { title: 'Document Total', dataIndex: 'documentTotal', align: 'right', render: (v?: number) => formatMoney(v) },
              {
                title: 'AI Confidence',
                dataIndex: 'aiConfidence',
                width: 140,
                render: (v?: number) =>
                  v === undefined ? '-' : <Progress percent={v} size="small" strokeColor={v < threshold ? '#EA8A0C' : '#16A34A'} format={(p) => `${p}%`} />,
              },
              { title: 'Upload Date', dataIndex: 'uploadedAt', width: 150, render: (v: string) => formatDateTime(v) },
              { title: 'Status', dataIndex: 'status', width: 160, render: (s: PoDocument['status']) => <StatusBadge status={s} /> },
              {
                title: 'Action',
                width: 130,
                fixed: 'right',
                render: (_, r) => (
                  <Button type="primary" size="small" icon={<FileSearch size={14} />} onClick={(e) => { e.stopPropagation(); open(r); }}>
                    ตรวจสอบ
                  </Button>
                ),
              },
            ]}
          />
        </Card>
      )}
    </>
  );
};

export default ReviewQueuePage;
