import { Alert, Descriptions, Flex, Modal, Tabs, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { AuditAction, SalesOrder } from '@/types';
import { AuditTimeline } from '@/components/AuditTimeline';
import { DocumentViewer } from '@/components/DocumentViewer';
import { ErrorState } from '@/components/ErrorState';
import { JobLogs } from '@/components/JobLogs';
import { LoadingState } from '@/components/LoadingState';
import { SalesOrderReadOnly } from '@/components/SalesOrderReadOnly';
import { auditService } from '@/services/audit.service';
import { documentService } from '@/services/document.service';
import { processingService } from '@/services/processing.service';
import { reviewService } from '@/services/review.service';
import { formatDateTime, formatMoney } from '@/utils/format';
import { ApprovedBy } from './ApprovedBy';

export type SoTab = 'detail' | 'pdf' | 'approval' | 'posting';

const APPROVAL_ACTIONS: AuditAction[] = ['SUBMIT', 'APPROVE', 'REJECT', 'RETURN', 'AUTO_APPROVED'];

interface Props {
  salesOrder: SalesOrder | null;
  tab: SoTab;
  onTabChange: (tab: SoTab) => void;
  onClose: () => void;
}

const Content = ({ so, tab, onTabChange }: { so: SalesOrder; tab: SoTab; onTabChange: (t: SoTab) => void }) => {
  const id = so.documentId;
  const { data, error, refetch } = useQuery({ queryKey: ['so-detail', id], queryFn: () => reviewService.getReviewData(id) });
  const { data: audit } = useQuery({ queryKey: ['audit', id], queryFn: () => auditService.list({ documentId: id }) });
  const { data: jobs = [] } = useQuery({ queryKey: ['posting-jobs', id], queryFn: () => processingService.listPostingJobs(id) });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data) return <LoadingState height={400} />;
  const doc = data.document;

  return (
    <Tabs
      activeKey={tab}
      onChange={(k) => onTabChange(k as SoTab)}
      items={[
        {
          key: 'detail',
          label: 'SO Detail',
          children: (
            <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
              <SalesOrderReadOnly salesOrder={so} context={data.context} />
            </div>
          ),
        },
        {
          key: 'pdf',
          label: 'Original Document',
          children: (
            <div style={{ height: '65vh' }}>
              {documentService.fileUrl(doc) ? (
                <DocumentViewer url={documentService.fileUrl(doc)} fileName={doc.fileName} fileType={doc.fileType} />
              ) : (
                <Alert type="info" showIcon title="ไม่มีไฟล์สำหรับแสดง" description="ไฟล์ที่อัปโหลดเองเปิดดูได้เฉพาะก่อนรีเฟรชหน้าเว็บ" />
              )}
            </div>
          ),
        },
        {
          key: 'approval',
          label: 'Approval History',
          children: (
            <Flex vertical gap={16}>
              <Descriptions
                size="small"
                bordered
                column={{ xs: 1, md: 2 }}
                items={[
                  { key: 'by', label: 'Approved By', children: <ApprovedBy so={so} /> },
                  { key: 'at', label: 'วันที่อนุมัติ', children: formatDateTime(so.approvedAt) },
                  { key: 'submitted', label: so.approvalType === 'AUTO' ? 'ผู้กด Confirm & Post' : 'ผู้ส่งขออนุมัติ', children: so.confirmedBy ?? doc.submittedBy ?? '-' },
                  { key: 'total', label: 'ยอดรวมตอนอนุมัติ', children: formatMoney(so.approvalSnapshot?.grandTotal ?? so.grandTotal, so.header.DocCurrency) },
                ]}
              />
              <AuditTimeline logs={(audit?.items ?? []).filter((l) => APPROVAL_ACTIONS.includes(l.action))} />
            </Flex>
          ),
        },
        {
          key: 'posting',
          label: 'Posting Result',
          children: (
            <Flex vertical gap={16}>
              <Descriptions
                size="small"
                bordered
                column={{ xs: 1, md: 2 }}
                items={[
                  { key: 'entry', label: 'SAP DocEntry', children: so.sapDocEntry ?? '-' },
                  { key: 'num', label: 'SAP DocNum', children: so.sapDocNum ?? '-' },
                  { key: 'at', label: 'Posted Date', children: formatDateTime(so.postedAt) },
                  { key: 'result', label: 'ผลลัพธ์', children: <Tag color="success">สร้าง SO สำเร็จ (Mock)</Tag> },
                ]}
              />
              {jobs.map((j) => (
                <div key={j.id}>
                  <Typography.Text strong>{j.id}</Typography.Text>
                  <Typography.Text type="secondary"> · Retry {j.retryCount} ครั้ง</Typography.Text>
                  <JobLogs logs={j.logs} />
                </div>
              ))}
            </Flex>
          ),
        },
      ]}
    />
  );
};

/** รายละเอียด SO ที่สร้างใน SAP แล้ว: ข้อมูล SO, เอกสารต้นฉบับ, ประวัติอนุมัติ, ผลการส่ง SAP */
export const SalesOrderModal = ({ salesOrder: so, tab, onTabChange, onClose }: Props) => (
  <Modal open={!!so} onCancel={onClose} footer={null} width={1100} style={{ top: 32 }} destroyOnHidden title={so ? `SAP DocNum ${so.sapDocNum} · ${so.header.NumAtCard}` : ''}>
    {so && <Content so={so} tab={tab} onTabChange={onTabChange} />}
  </Modal>
);
