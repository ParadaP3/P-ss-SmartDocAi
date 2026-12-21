import { useMemo, useState } from 'react';
import { Alert, App, Button, Card, Collapse, Flex, Grid, Splitter, Tag, Tooltip, Typography } from 'antd';
import { ArrowLeft, CheckCircle2, Undo2, XCircle } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ApprovalDialog, type ApprovalAction } from '@/components/ApprovalDialog';
import { AuditTimeline } from '@/components/AuditTimeline';
import { DocumentViewer } from '@/components/DocumentViewer';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { SalesOrderReadOnly } from '@/components/SalesOrderReadOnly';
import { StatusBadge } from '@/components/StatusBadge';
import { ValidationPanel } from '@/components/ValidationPanel';
import { PATHS } from '@/constants/routes';
import { approvalService } from '@/services/approval.service';
import { auditService } from '@/services/audit.service';
import { documentService } from '@/services/document.service';
import { reviewService } from '@/services/review.service';
import { formatDateTime } from '@/utils/format';
import { categoryLevel, hasValidationError, validateSalesOrder, VALIDATION_CATEGORIES } from '@/utils/so-validation';

const DONE_MESSAGE: Record<ApprovalAction, string> = {
  APPROVE: 'อนุมัติแล้ว และส่งเข้า Posting Queue',
  REJECT: 'ปฏิเสธเอกสารแล้ว',
  RETURN: 'ส่งกลับไปแก้ไขที่ SO Review แล้ว',
};

/** SCREEN 06 — รายละเอียดเอกสารรออนุมัติ (เอกสารต้นฉบับคู่กับ SO แบบ Read Only) */
const ApprovalDetailPage = () => {
  const { documentId = '' } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const isDesktop = !!Grid.useBreakpoint().lg;
  const [action, setAction] = useState<ApprovalAction | null>(null);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['approval-detail', documentId], queryFn: () => reviewService.getReviewData(documentId) });
  const { data: audit } = useQuery({ queryKey: ['audit', documentId], queryFn: () => auditService.list({ documentId }) });

  const so = data?.salesOrder;
  const results = useMemo(() => (so && data ? validateSalesOrder(so, data.context) : []), [so, data]);

  const act = useMutation({
    mutationFn: (v: { action: ApprovalAction; reason?: string }) => approvalService.act({ documentId, ...v }),
    onSuccess: (_, v) => {
      setAction(null);
      message.success(`${documentId}: ${DONE_MESSAGE[v.action]}`);
      navigate(PATHS.approval);
    },
    onError: (e) => {
      setAction(null);
      message.error(e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ');
    },
  });

  if (isLoading) return <LoadingState height="60vh" tip="กำลังโหลดเอกสาร..." />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  const doc = data.document;
  const pending = doc.status === 'PENDING_APPROVAL';
  const hasError = hasValidationError(results);
  const countOf = (lv: 'ERROR' | 'WARNING') => VALIDATION_CATEGORIES.filter((c) => categoryLevel(results, c.key) === lv).length;
  const errors = countOf('ERROR');
  const warnings = countOf('WARNING');

  const viewer = <DocumentViewer url={documentService.fileUrl(doc)} fileName={doc.fileName} fileType={doc.fileType} />;

  const panel = !so ? (
    <Card style={{ margin: 12 }}>
      <EmptyState title="ยังไม่มีข้อมูล Sales Order" />
    </Card>
  ) : (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
        <Flex vertical gap={12}>
          {!pending && <Alert type="info" showIcon title={`เอกสารสถานะ ${doc.status} — ไม่ได้อยู่ระหว่างรออนุมัติ`} />}
          <Collapse
            defaultActiveKey={errors || warnings ? ['validation'] : []}
            items={[
              {
                key: 'validation',
                label: (
                  <Flex align="center" gap={8} wrap>
                    <Typography.Text strong>ผล Validation</Typography.Text>
                    {errors > 0 && <Tag color="error">ERROR {errors}</Tag>}
                    {warnings > 0 && <Tag color="warning">WARNING {warnings}</Tag>}
                    {!errors && !warnings && <Tag color="success">PASS ทั้งหมด</Tag>}
                  </Flex>
                ),
                children: <ValidationPanel results={results} />,
              },
              {
                key: 'history',
                label: <Typography.Text strong>ประวัติการแก้ไขและการทำงาน ({audit?.total ?? 0})</Typography.Text>,
                children: <AuditTimeline logs={audit?.items ?? []} />,
              },
            ]}
          />
          <SalesOrderReadOnly salesOrder={so} context={data.context} results={results} />
        </Flex>
      </div>
      {pending && (
        <Flex justify="flex-end" gap={8} wrap style={{ padding: '10px 14px', borderTop: '1px solid #E4E8EE', background: '#fff', position: 'sticky', bottom: 0, zIndex: 2 }}>
          <Button danger icon={<XCircle size={16} />} onClick={() => setAction('REJECT')}>Reject</Button>
          <Button icon={<Undo2 size={16} />} onClick={() => setAction('RETURN')}>Return for Correction</Button>
          <Tooltip title={hasError ? 'ยังมี Validation Error กรุณาส่งกลับแก้ไข' : undefined} styles={{ root: { pointerEvents: 'none' } }}>
            <Button type="primary" icon={<CheckCircle2 size={16} />} disabled={hasError} onClick={() => setAction('APPROVE')}>Approve</Button>
          </Tooltip>
        </Flex>
      )}
    </div>
  );

  return (
    <>
      <Flex align="center" gap={10} style={{ marginBottom: 12 }}>
        <Button type="text" icon={<ArrowLeft size={18} />} onClick={() => navigate(PATHS.approval)} aria-label="กลับไป Approval Center" />
        <div>
          <Flex align="center" gap={8} wrap>
            <Typography.Title level={4} style={{ margin: 0 }}>Approval · {doc.id}</Typography.Title>
            <StatusBadge status={doc.status} />
          </Flex>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            {doc.customerPo ?? '-'} · {doc.customerName ?? '-'} · ส่งโดย {doc.submittedBy ?? '-'} เมื่อ {formatDateTime(doc.submittedAt)}
          </Typography.Text>
        </div>
      </Flex>

      {isDesktop ? (
        <Splitter style={{ height: 'calc(100vh - 200px)', minHeight: 560, background: '#fff', borderRadius: 8, border: '1px solid #E4E8EE', overflow: 'hidden' }}>
          <Splitter.Panel defaultSize="45%" min="25%" max="70%">{viewer}</Splitter.Panel>
          <Splitter.Panel min="30%">
            <div style={{ height: '100%', background: '#F8FAFC' }}>{panel}</div>
          </Splitter.Panel>
        </Splitter>
      ) : (
        <Flex vertical gap={12}>
          <div style={{ height: '70vh', border: '1px solid #E4E8EE', borderRadius: 8, overflow: 'hidden' }}>{viewer}</div>
          <div style={{ border: '1px solid #E4E8EE', borderRadius: 8, background: '#F8FAFC' }}>{panel}</div>
        </Flex>
      )}

      <ApprovalDialog action={action} document={doc} loading={act.isPending} onCancel={() => setAction(null)} onConfirm={(a, reason) => act.mutate({ action: a, reason })} />
    </>
  );
};

export default ApprovalDetailPage;
