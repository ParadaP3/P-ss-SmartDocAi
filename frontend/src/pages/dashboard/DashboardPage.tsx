import { useMemo, useState, type ReactNode } from 'react';
import { Button, Col, DatePicker, Row, Typography } from 'antd';
import { AlertOctagon, CheckCircle2, ClipboardCheck, FileText, Loader, RotateCw, SearchCheck, Upload } from 'lucide-react';
import dayjs, { type Dayjs } from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { PageHeader } from '@/components/PageHeader';
import { SummaryCard } from '@/components/SummaryCard';
import { canAccess, PATHS } from '@/constants/routes';
import { STATUS_GROUPS, type StatusGroup } from '@/constants/status';
import { useAuth } from '@/contexts/AuthContext';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';
import { useDashboard } from '@/hooks/useDashboard';
import { mockStore } from '@/mocks/store';
import type { DashboardSummary } from '@/types';
import { AccuracyChart, DailyProcessingChart, MonthlySoChart, ProcessingTimeChart, StatusDistributionChart } from './charts';
import { PendingTasks, RecentDocuments, RecentSalesOrders, SystemStatus } from './lists';

const CARDS: {
  key: keyof DashboardSummary;
  group: StatusGroup;
  title: string;
  subtitle: string;
  icon: ReactNode;
  color: string;
  bg: string;
}[] = [
  { key: 'total', group: 'total', title: 'Total Documents', subtitle: 'เอกสารทั้งหมด', icon: <FileText size={20} />, color: '#1E3A5F', bg: '#E8EEF6' },
  { key: 'processing', group: 'processing', title: 'Processing', subtitle: 'อยู่ระหว่างดำเนินการ', icon: <Loader size={20} />, color: '#1D4ED8', bg: '#EFF6FF' },
  { key: 'pendingReview', group: 'pendingReview', title: 'Pending Review', subtitle: 'รอตรวจสอบ', icon: <SearchCheck size={20} />, color: '#C2410C', bg: '#FFF7ED' },
  { key: 'pendingApproval', group: 'pendingApproval', title: 'Pending Approval', subtitle: 'รออนุมัติ', icon: <ClipboardCheck size={20} />, color: '#7E22CE', bg: '#FAF5FF' },
  { key: 'completed', group: 'completed', title: 'Completed', subtitle: 'สร้าง SO สำเร็จ', icon: <CheckCircle2 size={20} />, color: '#15803D', bg: '#F0FDF4' },
  { key: 'error', group: 'error', title: 'Error', subtitle: 'ผิดพลาด / ต้องแก้ไข', icon: <AlertOctagon size={20} />, color: '#B91C1C', bg: '#FEF2F2' },
];

/** การ์ด Pending Approval เมื่อปิดขั้นตอน Approval */
const APPROVAL_OFF_CARD = { subtitle: 'ปิด Approval อยู่', color: '#94A3B8', bg: '#F1F5F9' };

const PRESETS = [
  { label: '7 วันล่าสุด', value: [dayjs().subtract(6, 'day'), dayjs()] as [Dayjs, Dayjs] },
  { label: '30 วันล่าสุด', value: [dayjs().subtract(29, 'day'), dayjs()] as [Dayjs, Dayjs] },
  { label: '90 วันล่าสุด', value: [dayjs().subtract(89, 'day'), dayjs()] as [Dayjs, Dayjs] },
  { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs()] as [Dayjs, Dayjs] },
];

/** SCREEN 02 — Dashboard */
const DashboardPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [range, setRange] = useState<[Dayjs, Dayjs]>(PRESETS[1].value);
  const query = useMemo(() => ({ from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD') }), [range]);
  const { data, isLoading, isError, error, refetch, isFetching } = useDashboard(query);
  const { approvalEnabled } = useApprovalConfig();
  const canUpload = canAccess(user?.role, 'upload');
  const canOpenDocuments = canAccess(user?.role, 'documents');

  const openDocuments = (group: StatusGroup) => {
    const params = new URLSearchParams({ from: query.from, to: query.to });
    if (group !== 'total') params.set('status', STATUS_GROUPS[group].join(','));
    navigate(`${PATHS.documents}?${params.toString()}`);
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`ภาพรวมการทำงานของระบบ · สวัสดี ${user?.fullName ?? ''}`}
        extra={
          <>
            <DatePicker.RangePicker
              value={range}
              presets={PRESETS}
              allowClear={false}
              format="DD/MM/YYYY"
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])}
              aria-label="ช่วงวันที่"
            />
            <Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading} aria-label="รีเฟรช" />
            {canUpload && (
              <Button type="primary" icon={<Upload size={16} />} onClick={() => navigate(PATHS.upload)}>
                Upload Document
              </Button>
            )}
          </>
        }
      />

      {isError ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            {CARDS.map((c) => (c.key === 'pendingApproval' && !approvalEnabled ? { ...c, ...APPROVAL_OFF_CARD } : c)).map((c) => (
              <Col key={c.key} xs={12} md={8} xl={4}>
                <SummaryCard
                  title={c.title}
                  subtitle={c.subtitle}
                  value={data?.summary[c.key] ?? 0}
                  icon={c.icon}
                  color={c.color}
                  bg={c.bg}
                  muted={c.key === 'pendingApproval' && !approvalEnabled}
                  loading={isLoading}
                  onClick={canOpenDocuments ? () => openDocuments(c.group) : undefined}
                />
              </Col>
            ))}
          </Row>

          {isLoading || !data ? (
            <LoadingState height={400} />
          ) : (
            <>
              <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
                <Col xs={24} xl={16}>
                  <DailyProcessingChart data={data.dailyProcessing} />
                </Col>
                <Col xs={24} xl={8}>
                  <StatusDistributionChart data={data.statusDistribution} />
                </Col>
                <Col xs={24} lg={8}>
                  <AccuracyChart data={data.accuracy} threshold={mockStore.get().settings.ai.confidenceThreshold} />
                </Col>
                <Col xs={24} lg={8}>
                  <MonthlySoChart data={data.monthlySalesOrders} />
                </Col>
                <Col xs={24} lg={8}>
                  <ProcessingTimeChart data={data.processingTime} />
                </Col>
              </Row>

              <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
                <Col xs={24} xl={14}>
                  <RecentDocuments data={data.recentDocuments} />
                </Col>
                <Col xs={24} xl={10}>
                  <PendingTasks data={data.pendingTasks} />
                </Col>
                <Col xs={24} xl={14}>
                  <RecentSalesOrders data={data.recentSalesOrders} />
                </Col>
                <Col xs={24} xl={10}>
                  <SystemStatus data={data.systemStatus} />
                </Col>
              </Row>
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 16, marginBottom: 0 }}>
                กราฟรายวันและรายเดือนรวมปริมาณงานย้อนหลังจำลอง (Mock) เพื่อการสาธิต · Summary Cards นับจากเอกสารใน Shared Mock Store ตามช่วงวันที่ที่เลือก
              </Typography.Paragraph>
            </>
          )}
        </>
      )}
    </>
  );
};

export default DashboardPage;
