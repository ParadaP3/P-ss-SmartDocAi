import type { ReactNode } from 'react';
import { Badge, Button, Card, Flex, List, Table, Tag, Typography } from 'antd';
import { ArrowRight, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { PendingTask, PoDocument, SalesOrder, SystemHealth, SystemStatusItem } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { StatusBadge } from '@/components/StatusBadge';
import { PATHS } from '@/constants/routes';
import { formatDate, formatDateTime, formatMoney, formatRelative } from '@/utils/format';

const viewAll = (to: string, navigate: (p: string) => void) => (
  <Button type="link" size="small" onClick={() => navigate(to)} style={{ paddingInline: 0 }}>
    ดูทั้งหมด <ArrowRight size={14} style={{ verticalAlign: -2 }} />
  </Button>
);

export const RecentDocuments = ({ data }: { data: PoDocument[] }) => {
  const navigate = useNavigate();
  return (
    <Card title="Recent Documents" extra={viewAll(PATHS.documents, navigate)} styles={{ body: { padding: 0 } }} style={{ height: '100%' }}>
      <Table<PoDocument>
        size="small"
        rowKey="id"
        dataSource={data}
        pagination={false}
        scroll={{ x: 560 }}
        locale={{ emptyText: <EmptyState compact title="ยังไม่มีเอกสาร" /> }}
        columns={[
          {
            title: 'Document ID',
            dataIndex: 'id',
            render: (id: string, r) => (
              <div>
                <Typography.Text strong style={{ fontSize: 13 }}>{id}</Typography.Text>
                <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }} ellipsis>{r.fileName}</Typography.Text>
              </div>
            ),
          },
          { title: 'Customer', dataIndex: 'customerName', ellipsis: true, render: (v?: string) => v ?? <Typography.Text type="secondary">รอ AI อ่าน</Typography.Text> },
          { title: 'Upload Date', dataIndex: 'uploadedAt', width: 140, render: (v: string) => formatDateTime(v) },
          { title: 'Status', dataIndex: 'status', width: 160, render: (s: PoDocument['status']) => <StatusBadge status={s} size="small" /> },
        ]}
      />
    </Card>
  );
};

export const RecentSalesOrders = ({ data }: { data: SalesOrder[] }) => {
  const navigate = useNavigate();
  return (
    <Card title="Recent Sales Orders" extra={viewAll(PATHS.salesOrders, navigate)} styles={{ body: { padding: 0 } }} style={{ height: '100%' }}>
      <Table<SalesOrder>
        size="small"
        rowKey="id"
        dataSource={data}
        pagination={false}
        scroll={{ x: 520 }}
        locale={{ emptyText: <EmptyState compact title="ยังไม่มี Sales Order" /> }}
        columns={[
          {
            title: 'SAP DocNum',
            dataIndex: 'sapDocNum',
            render: (v: number, r) => (
              <div>
                <Typography.Text strong style={{ fontSize: 13 }}>{v}</Typography.Text>
                <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{r.header.NumAtCard}</Typography.Text>
              </div>
            ),
          },
          { title: 'CardName', render: (_, r) => r.header.CardName, ellipsis: true },
          { title: 'Total', dataIndex: 'grandTotal', align: 'right', width: 150, render: (v: number) => formatMoney(v) },
          { title: 'Posted', dataIndex: 'postedAt', width: 100, render: (v?: string) => formatDate(v) },
        ]}
      />
    </Card>
  );
};

export const PendingTasks = ({ data }: { data: PendingTask[] }) => {
  const navigate = useNavigate();
  return (
    <Card title={<Flex align="center" gap={8}>Pending Tasks <Badge count={data.length} color="#EA8A0C" /></Flex>} style={{ height: '100%' }} styles={{ body: { paddingTop: 4 } }}>
      {data.length === 0 ? (
        <EmptyState compact title="ไม่มีงานค้าง" description="งานที่ต้องดำเนินการของคุณจะแสดงที่นี่" />
      ) : (
        <List
          dataSource={data}
          renderItem={(t) => (
            <List.Item
              style={{ cursor: 'pointer', paddingInline: 4 }}
              onClick={() => navigate(t.link)}
              extra={<ArrowRight size={16} color="#9CA3AF" />}
            >
              <List.Item.Meta
                title={<Typography.Text style={{ fontSize: 13 }}>{t.title}</Typography.Text>}
                description={
                  <Flex gap={8} align="center" wrap>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.documentId}</Typography.Text>
                    <StatusBadge status={t.status} size="small" />
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{formatRelative(t.createdAt)}</Typography.Text>
                  </Flex>
                }
              />
            </List.Item>
          )}
        />
      )}
    </Card>
  );
};

const HEALTH: Record<SystemHealth, { color: string; label: string; icon: ReactNode }> = {
  ONLINE: { color: 'success', label: 'Online', icon: <CheckCircle2 size={14} /> },
  DEGRADED: { color: 'warning', label: 'Degraded', icon: <AlertTriangle size={14} /> },
  OFFLINE: { color: 'error', label: 'Offline', icon: <XCircle size={14} /> },
};

export const SystemStatus = ({ data }: { data: SystemStatusItem[] }) => (
  <Card title="System Status" extra={<Tag>Mock</Tag>} style={{ height: '100%' }} styles={{ body: { paddingTop: 4 } }}>
    <List
      dataSource={data}
      renderItem={(s) => (
        <List.Item style={{ paddingInline: 4 }}>
          <List.Item.Meta
            title={<Typography.Text style={{ fontSize: 13 }}>{s.name}</Typography.Text>}
            description={
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {[s.latencyMs !== undefined ? `${s.latencyMs} ms` : null, s.note].filter(Boolean).join(' · ') || '-'}
              </Typography.Text>
            }
          />
          <Tag color={HEALTH[s.status].color} icon={HEALTH[s.status].icon} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0 }}>
            {HEALTH[s.status].label}
          </Tag>
        </List.Item>
      )}
    />
  </Card>
);
