import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Badge, Button, Card, Collapse, Flex, Grid, Splitter, Tag, Tooltip, Typography } from 'antd';
import { ArrowLeft, CheckCheck, RotateCcw, Save, Send, ShieldCheck, XCircle } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import type { PriceMode, SalesOrder, SOHeader, SOLine, ValidationResult } from '@/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DocumentSummary } from '@/components/DocumentSummary';
import { DocumentViewer } from '@/components/DocumentViewer';
import { EditableItemTable } from '@/components/EditableItemTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { SalesOrderForm } from '@/components/SalesOrderForm';
import { StatusBadge } from '@/components/StatusBadge';
import { ValidationPanel } from '@/components/ValidationPanel';
import { PATHS } from '@/constants/routes';
import { EDITABLE_STATUSES } from '@/constants/status';
import { useAuth } from '@/contexts/AuthContext';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';
import { documentService } from '@/services/document.service';
import { reviewService, type ReviewData } from '@/services/review.service';
import { mockStore } from '@/mocks/store';
import { calcTotals, recalcLines } from '@/utils/so-calc';
import { categoryLevel, hasValidationError, validateSalesOrder, VALIDATION_CATEGORIES } from '@/utils/so-validation';

type DialogKind = 'reset' | 'reject' | 'submit' | null;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** SCREEN 05 — SO Review (Split Screen 45:55) */
const SoReviewPage = () => {
  const { documentId = '' } = useParams();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['review', documentId],
    queryFn: () => reviewService.getReviewData(documentId),
    // ไม่ refetch อัตโนมัติระหว่างแก้ไข เพื่อไม่ให้ข้อมูลที่กำลังแก้ถูกเขียนทับ
    staleTime: Infinity,
    // เอกสารที่ถูกส่งกลับแก้ไขต้องโหลดใหม่เสมอ ไม่ใช้ cache จากการเปิดครั้งก่อน
    gcTime: 0,
  });

  if (isLoading) return <LoadingState height="60vh" tip="กำลังโหลดเอกสาร..." />;
  if (isError || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  // key = documentId → state ภายในรีเซ็ตเมื่อเปลี่ยนเอกสาร
  return <ReviewWorkspace key={documentId} data={data} />;
};

const ReviewWorkspace = ({ data }: { data: ReviewData }) => {
  const { document: doc, context } = data;
  const navigate = useNavigate();
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isDesktop = !!screens.lg;
  const settings = mockStore.get().settings;
  const { user } = useAuth();
  const { approvalEnabled } = useApprovalConfig();
  const submitLabel = approvalEnabled ? 'Submit for Approval' : 'Confirm & Post';

  const [baseline, setBaseline] = useState<SalesOrder | undefined>(data.salesOrder);
  const [draft, setDraft] = useState<SalesOrder | undefined>(data.salesOrder);
  const [docStatus, setDocStatus] = useState(doc.status);
  const [results, setResults] = useState<ValidationResult[]>(() =>
    data.salesOrder ? data.salesOrder.lastValidation?.results ?? validateSalesOrder(data.salesOrder, context) : [],
  );
  const [validatedAt, setValidatedAt] = useState(data.salesOrder?.lastValidation?.at);
  const [validatedBy, setValidatedBy] = useState(data.salesOrder?.lastValidation?.by);
  const [validatedSnapshot, setValidatedSnapshot] = useState<SalesOrder | undefined>(data.salesOrder);
  const [dialog, setDialog] = useState<DialogKind>(null);

  const readOnly = !EDITABLE_STATUSES.includes(docStatus);
  const dirty = !!draft && !same(draft, baseline);
  const stale = !!draft && !same(draft, validatedSnapshot);
  const totals = useMemo(() => (draft ? calcTotals(draft.lines, draft.priceMode) : undefined), [draft]);
  /** ตรวจแบบ live เพื่อบังคับห้าม Submit เมื่อมี ERROR */
  const liveResults = useMemo(() => (draft ? validateSalesOrder(draft, context) : []), [draft, context]);
  const liveHasError = hasValidationError(liveResults);

  // เตือนเมื่อปิดหน้าโดยยังไม่บันทึก
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const patchDraft = (fn: (so: SalesOrder) => SalesOrder) => setDraft((d) => (d ? fn(d) : d));

  const onHeaderChange = (patch: Partial<SOHeader>, field: keyof SOHeader) =>
    patchDraft((so) => ({ ...so, header: { ...so.header, ...patch }, headerLowConfidence: so.headerLowConfidence?.filter((f) => f !== field) }));

  const onLinesChange = (lines: SOLine[]) => patchDraft((so) => ({ ...so, lines }));

  const onPriceModeChange = (mode: PriceMode) => patchDraft((so) => ({ ...so, priceMode: mode, lines: recalcLines(so.lines, mode) }));

  const saveMut = useMutation({
    mutationFn: (so: SalesOrder) => reviewService.saveDraft(so),
    onSuccess: (saved) => {
      setBaseline(saved);
      setDraft(saved);
      message.success('บันทึก Draft เรียบร้อย');
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'),
  });

  const validateMut = useMutation({
    mutationFn: (so: SalesOrder) => reviewService.validate(so),
    onSuccess: (rs, so) => {
      setResults(rs);
      setValidatedSnapshot(so);
      setValidatedAt(new Date().toISOString());
      setValidatedBy(user?.username);
      const errors = VALIDATION_CATEGORIES.filter((c) => categoryLevel(rs, c.key) === 'ERROR').length;
      const warnings = VALIDATION_CATEGORIES.filter((c) => categoryLevel(rs, c.key) === 'WARNING').length;
      if (errors) message.error(`พบ ERROR ${errors} หัวข้อ — ยังไม่สามารถ ${submitLabel} ได้`);
      else if (warnings) message.warning(`ผ่านการตรวจสอบ โดยมี WARNING ${warnings} หัวข้อ`);
      else message.success('ผ่านการตรวจสอบครบทั้ง 8 หัวข้อ');
    },
  });

  const submitMut = useMutation({
    mutationFn: async ({ so, post }: { so: SalesOrder; post: boolean }) => {
      if (post) await reviewService.confirmAndPost(so);
      else await reviewService.submitForApproval(so);
    },
    onSuccess: (_, { post }) => {
      setDialog(null);
      setDocStatus(post ? 'APPROVED' : 'PENDING_APPROVAL');
      message.success(post ? `อนุมัติ ${doc.id} อัตโนมัติและส่งเข้า Posting Queue แล้ว` : `ส่ง ${doc.id} เข้าสู่ Approval Center แล้ว`);
      navigate(PATHS.review);
    },
    onError: (e) => {
      setDialog(null);
      message.error(e instanceof Error ? e.message : 'Submit ไม่สำเร็จ');
    },
  });

  const rejectMut = useMutation({
    mutationFn: (reason: string) => reviewService.reject(doc.id, reason),
    onSuccess: () => {
      setDialog(null);
      message.success(`ปฏิเสธเอกสาร ${doc.id} แล้ว`);
      navigate(PATHS.review);
    },
    onError: (e) => message.error(e instanceof Error ? e.message : 'ไม่สำเร็จ'),
  });

  const onSubmitClick = () => {
    if (!draft) return;
    if (liveHasError) {
      // แสดงผลตรวจล่าสุดให้เห็นว่า ERROR อยู่ที่ไหน
      validateMut.mutate(draft);
      return;
    }
    setDialog('submit');
  };

  const busy = saveMut.isPending || validateMut.isPending || submitMut.isPending || rejectMut.isPending;

  /* ------------------------------ Left panel ------------------------------ */
  const viewer = <DocumentViewer url={documentService.fileUrl(doc)} fileName={doc.fileName} fileType={doc.fileType} />;

  /* ------------------------------ Right panel ----------------------------- */
  const errorCats = VALIDATION_CATEGORIES.filter((c) => categoryLevel(results, c.key) === 'ERROR').length;
  const warnCats = VALIDATION_CATEGORIES.filter((c) => categoryLevel(results, c.key) === 'WARNING').length;
  const lowConfCount = (draft?.lines.reduce((s, l) => s + (l.lowConfidenceFields?.length ?? 0), 0) ?? 0) + (draft?.headerLowConfidence?.length ?? 0);

  const badItem = liveResults.find((r) => r.category === 'ITEM_MAPPING' && r.level !== 'PASS' && r.lineNum !== undefined);
  const badItemCode = draft?.lines.find((l) => l.LineNum === badItem?.lineNum)?.CustomerItemCode;
  const mappingLinks = [
    ...(liveResults.some((r) => r.category === 'CUSTOMER_MAPPING' && r.field === 'CardCode')
      ? [{ label: 'เปิด Customer Mapping', to: `${PATHS.customerMapping}?search=${encodeURIComponent(doc.customerName ?? '')}` }]
      : []),
    ...(badItem ? [{ label: 'เปิด Item Mapping', to: `${PATHS.itemMapping}?search=${encodeURIComponent(badItemCode ?? '')}` }] : []),
  ];

  const actionBar = draft && (
    <Flex
      justify="space-between"
      align="center"
      wrap
      gap={8}
      style={{ padding: '10px 14px', borderTop: '1px solid #E4E8EE', background: '#fff', position: 'sticky', bottom: 0, zIndex: 2 }}
    >
      <Flex gap={8} wrap>
        <Button icon={<Save size={16} />} disabled={readOnly || !dirty} loading={saveMut.isPending} onClick={() => saveMut.mutate(draft)}>
          Save Draft
        </Button>
        <Button icon={<ShieldCheck size={16} />} disabled={readOnly || busy} loading={validateMut.isPending} onClick={() => validateMut.mutate(draft)}>
          Validate
        </Button>
        <Button icon={<RotateCcw size={16} />} disabled={readOnly || !dirty || busy} onClick={() => setDialog('reset')}>
          Reset Changes
        </Button>
      </Flex>
      <Flex gap={8} wrap>
        <Button danger icon={<XCircle size={16} />} disabled={readOnly || busy} onClick={() => setDialog('reject')}>
          Reject Document
        </Button>
        <Tooltip styles={{ root: { pointerEvents: 'none' } }} title={liveHasError ? `ยังมี Validation Error — แก้ไขให้ครบก่อน ${submitLabel} (คลิกเพื่อดูรายละเอียด)` : undefined}>
          <Button type="primary" icon={<Send size={16} />} disabled={readOnly || busy} onClick={onSubmitClick} danger={liveHasError}>
            {submitLabel}
          </Button>
        </Tooltip>
      </Flex>
    </Flex>
  );

  const soPanel = !draft ? (
    <Card style={{ margin: 12 }}>
      <EmptyState
        title="ยังไม่มีข้อมูล Sales Order"
        description={doc.errorMessage ?? `เอกสารสถานะ ${doc.status} ยังไม่ผ่านขั้นตอน AI Extraction`}
      />
    </Card>
  ) : (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
        <Flex vertical gap={12}>
          {readOnly && (
            <Alert
              type="info"
              showIcon
              title={`เอกสารสถานะ ${docStatus} — แสดงแบบอ่านอย่างเดียว`}
              description="ข้อมูล SO หลัง Submit/Approve ไม่สามารถแก้ไขโดยตรงได้ หากต้องแก้ไขต้องให้ผู้อนุมัติส่งกลับมาตรวจสอบใหม่"
            />
          )}
          {!readOnly && doc.returnReason && (
            <Alert type="error" showIcon title="เอกสารถูกส่งกลับให้แก้ไข" description={doc.returnReason} />
          )}
          {!readOnly && lowConfCount > 0 && (
            <Alert
              type="warning"
              showIcon
              title={`AI อ่านข้อมูลไม่มั่นใจ ${lowConfCount} ช่อง (ไฮไลต์สีส้ม)`}
              description="กรุณาตรวจสอบกับเอกสารต้นฉบับด้านซ้าย เมื่อแก้ไขหรือยืนยันค่าแล้วไฮไลต์จะหายไป ช่องสีแดงคือ Validation Error / Mapping ไม่สำเร็จ"
            />
          )}

          {!readOnly && mappingLinks.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title="Mapping ยังไม่สมบูรณ์"
              description={
                <Flex gap={8} wrap align="center">
                  <span>แก้ไขที่ Master Data เพื่อให้เอกสารถัดไปจับคู่ได้เอง{dirty ? ' (บันทึก Draft ก่อนออกจากหน้านี้)' : ''}</span>
                  {mappingLinks.map((l) => (
                    <Button key={l.label} size="small" disabled={dirty} onClick={() => navigate(l.to)}>{l.label}</Button>
                  ))}
                </Flex>
              }
            />
          )}

          <Collapse
            defaultActiveKey={errorCats || warnCats ? ['validation'] : []}
            items={[
              {
                key: 'validation',
                label: (
                  <Flex align="center" gap={8} wrap>
                    <Typography.Text strong>Validation</Typography.Text>
                    {errorCats > 0 && <Tag color="error">ERROR {errorCats}</Tag>}
                    {warnCats > 0 && <Tag color="warning">WARNING {warnCats}</Tag>}
                    {!errorCats && !warnCats && <Tag color="success">PASS ทั้งหมด</Tag>}
                    {stale && !readOnly && <Badge status="processing" text={<Typography.Text type="secondary" style={{ fontSize: 12 }}>มีการแก้ไขหลังตรวจสอบ</Typography.Text>} />}
                  </Flex>
                ),
                children: <ValidationPanel results={results} validatedAt={validatedAt} validatedBy={validatedBy} stale={stale && !readOnly} />,
              },
            ]}
          />

          <Card title="SO Header" size="small">
            <SalesOrderForm
              header={draft.header}
              customers={context.customers}
              results={results}
              lowConfidence={draft.headerLowConfidence}
              readOnly={readOnly}
              onChange={onHeaderChange}
            />
          </Card>

          <Card title="SO Lines" size="small" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>ราคาที่ใช้คำนวณ: {draft.priceMode === 'EXCLUDE_VAT' ? 'UnitPrice' : 'GrossPrice'}</Typography.Text>}>
            <EditableItemTable
              lines={draft.lines}
              priceMode={draft.priceMode}
              items={context.items}
              results={results}
              readOnly={readOnly}
              defaultWarehouse={settings.document.defaultWarehouse}
              defaultVatGroup={settings.document.defaultVatGroup}
              onChange={onLinesChange}
            />
          </Card>

          <Card title="Document Summary" size="small">
            {totals && (
              <DocumentSummary
                totals={totals}
                originalTotal={draft.originalDocumentTotal}
                currency={draft.header.DocCurrency}
                priceMode={draft.priceMode}
                readOnly={readOnly}
                onPriceModeChange={onPriceModeChange}
              />
            )}
          </Card>
        </Flex>
      </div>
      {actionBar}
    </div>
  );

  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Flex align="center" gap={10} wrap>
          <Button type="text" icon={<ArrowLeft size={18} />} onClick={() => navigate(PATHS.review)} aria-label="กลับไปรายการรอตรวจ" />
          <div>
            <Flex align="center" gap={8} wrap>
              <Typography.Title level={4} style={{ margin: 0 }}>SO Review · {doc.id}</Typography.Title>
              <StatusBadge status={docStatus} />
              {dirty && <Tag color="orange">ยังไม่บันทึก</Tag>}
            </Flex>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {doc.fileName}
              {doc.customerName ? ` · ${doc.customerName}` : ''}
              {doc.aiConfidence !== undefined ? ` · AI Confidence ${doc.aiConfidence}%` : ''}
            </Typography.Text>
          </div>
        </Flex>
        {draft && !readOnly && !liveHasError && (
          <Tag icon={<CheckCheck size={12} style={{ verticalAlign: -1, marginRight: 4 }} />} color="success">
            พร้อม Submit
          </Tag>
        )}
      </Flex>

      {isDesktop ? (
        <Splitter
          style={{ height: 'calc(100vh - 200px)', minHeight: 560, background: '#fff', borderRadius: 8, border: '1px solid #E4E8EE', overflow: 'hidden' }}
        >
          <Splitter.Panel defaultSize="45%" min="25%" max="70%">
            {viewer}
          </Splitter.Panel>
          <Splitter.Panel min="30%">
            <div style={{ height: '100%', background: '#F8FAFC' }}>{soPanel}</div>
          </Splitter.Panel>
        </Splitter>
      ) : (
        <Flex vertical gap={12}>
          <div style={{ height: '70vh', border: '1px solid #E4E8EE', borderRadius: 8, overflow: 'hidden' }}>{viewer}</div>
          <Alert type="info" showIcon title="แนะนำให้ใช้หน้าจอ Desktop สำหรับตรวจสอบเอกสาร เพื่อดูเอกสารคู่กับข้อมูล SO" />
          <div style={{ border: '1px solid #E4E8EE', borderRadius: 8, background: '#F8FAFC' }}>{soPanel}</div>
        </Flex>
      )}

      <ConfirmDialog
        open={dialog === 'reset'}
        title="ยกเลิกการแก้ไขทั้งหมด?"
        content="ข้อมูลจะกลับไปเป็นค่าที่บันทึกล่าสุด การแก้ไขที่ยังไม่บันทึกจะหายไป"
        confirmText="Reset Changes"
        danger
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDraft(baseline);
          setDialog(null);
          message.info('คืนค่าข้อมูลเรียบร้อย');
        }}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        title={`ปฏิเสธเอกสาร ${doc.id}`}
        content="เอกสารจะเปลี่ยนสถานะเป็น REJECTED และไม่สามารถสร้าง Sales Order ได้"
        confirmText="Reject Document"
        danger
        requireReason
        reasonLabel="เหตุผลการปฏิเสธ"
        loading={rejectMut.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => rejectMut.mutate(reason ?? '')}
      />
      <ConfirmDialog
        open={dialog === 'submit'}
        title={approvalEnabled ? 'ส่งเอกสารเพื่อขออนุมัติ?' : 'ยืนยันและส่งสร้าง SO ทันที?'}
        content={
          totals &&
          `${approvalEnabled ? '' : 'ขณะนี้ปิดขั้นตอน Approval อยู่ เอกสารจะถูกอนุมัติอัตโนมัติโดยไม่ผ่านผู้อนุมัติ — '}ระบบจะบันทึกข้อมูลและส่ง ${doc.id} ยอดรวม ${totals.grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ${draft?.header.DocCurrency} เข้าสู่ ${approvalEnabled ? 'Approval Center' : 'Posting Queue ทันที'}${
            liveResults.some((r) => r.level === 'WARNING') ? ' (มี WARNING บางหัวข้อ)' : ''
          }`
        }
        confirmText={submitLabel}
        danger={!approvalEnabled}
        loading={submitMut.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => draft && submitMut.mutate({ so: draft, post: !approvalEnabled })}
      />
    </>
  );
};

export default SoReviewPage;
