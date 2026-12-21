import dayjs from 'dayjs';
import type {
  AppNotification,
  AuditLog,
  CustomerMapping,
  DocumentStatus,
  ItemMapping,
  PoDocument,
  ProcessingJob,
  SalesOrder,
  SOLine,
} from '@/types';
import { calcLineTotal, calcTotals, grossFromUnit } from '@/utils/so-calc';
import { seedCustomers } from './customers';
import { seedItems } from './items';
import { seedSettings } from './settings';
import { seedUsers } from './users';
import { DB_VERSION, type MockDb } from './db-types';

const ago = (days: number, hour = 10, minute = 0) =>
  dayjs().subtract(days, 'day').hour(hour).minute(minute).second(0).millisecond(0).toISOString();

const fakeSha = (seed: number) => {
  let h = '';
  let x = seed * 2654435761;
  for (let i = 0; i < 64; i += 1) {
    x = (x * 1103515245 + 12345) % 2147483648;
    h += (x % 16).toString(16);
  }
  return h;
};

interface DocSpec {
  status: DocumentStatus;
  customer: number; // index ใน seedCustomers
  daysAgo: number;
  lines: [item: number, qty: number][];
  uploader: string;
  fileType?: 'PDF' | 'PNG' | 'JPG';
  /** จำนวนที่ AI อ่านผิด (index บรรทัด -> qty ที่อ่านได้) */
  wrongQty?: Record<number, number>;
  /** ราคาที่ AI อ่านผิด (index บรรทัด -> UnitPrice ที่อ่านได้) */
  wrongPrice?: Record<number, number>;
  headerLowConfidence?: (keyof SalesOrder['header'])[];
  error?: string;
}

const DOC_SPECS: DocSpec[] = [
  { status: 'COMPLETED', customer: 0, daysAgo: 28, lines: [[0, 20], [1, 20], [2, 10]], uploader: 'sales' },
  { status: 'COMPLETED', customer: 1, daysAgo: 25, lines: [[3, 150], [4, 300]], uploader: 'sales' },
  { status: 'COMPLETED', customer: 2, daysAgo: 21, lines: [[7, 500], [8, 120], [9, 20]], uploader: 'sales2' },
  { status: 'COMPLETED', customer: 4, daysAgo: 16, lines: [[10, 12], [11, 48], [12, 30]], uploader: 'sales' },
  { status: 'COMPLETED', customer: 5, daysAgo: 11, lines: [[5, 8], [6, 25], [14, 1]], uploader: 'reviewer' },
  { status: 'COMPLETED', customer: 6, daysAgo: 6, lines: [[0, 40], [1, 40]], uploader: 'sales', fileType: 'PNG' },
  { status: 'PENDING_APPROVAL', customer: 3, daysAgo: 4, lines: [[3, 80], [4, 160], [14, 1]], uploader: 'sales' },
  { status: 'PENDING_APPROVAL', customer: 7, daysAgo: 3, lines: [[10, 20], [11, 60]], uploader: 'sales2' },
  { status: 'PENDING_REVIEW', customer: 0, daysAgo: 2, lines: [[0, 10], [1, 10], [2, 5]], uploader: 'sales', wrongQty: { 1: 100 } },
  { status: 'NEED_REVIEW', customer: 8, daysAgo: 2, lines: [[7, 1000], [8, 200], [9, 15]], uploader: 'sales', fileType: 'JPG', wrongPrice: { 0: 2.4 }, headerLowConfidence: ['DocDueDate'] },
  { status: 'NEED_MAPPING', customer: 9, daysAgo: 1, lines: [[12, 50], [13, 100]], uploader: 'reviewer' },
  { status: 'PROCESSING', customer: 1, daysAgo: 0, lines: [], uploader: 'sales' },
  { status: 'QUEUED', customer: 4, daysAgo: 0, lines: [], uploader: 'sales' },
  { status: 'ERROR', customer: 5, daysAgo: 1, lines: [], uploader: 'sales', fileType: 'JPG', error: 'AI Extraction ล้มเหลว: ไม่สามารถอ่านข้อความจากภาพได้ (ความละเอียดต่ำ)' },
  { status: 'POSTING_UNKNOWN', customer: 2, daysAgo: 2, lines: [[7, 300], [9, 10]], uploader: 'sales', error: 'SAP Service Layer Timeout — ไม่ทราบผลการสร้าง Sales Order' },
];

const statusHasCustomer = (s: DocumentStatus) => !['PROCESSING', 'QUEUED', 'ERROR', 'NEW'].includes(s);

export const createSeed = (): MockDb => {
  const documents: PoDocument[] = [];
  const salesOrders: SalesOrder[] = [];
  let docEntry = 1250;

  DOC_SPECS.forEach((spec, i) => {
    const n = i + 1;
    const id = `DOC-2026-${String(n).padStart(4, '0')}`;
    const customer = seedCustomers[spec.customer];
    const uploadedAt = ago(spec.daysAgo, 8 + (n % 9), (n * 7) % 60);
    const fileType = spec.fileType ?? 'PDF';
    const po = `PO-${customer.cardCode.slice(1)}-${String(2600 + n)}`;
    const hasCustomer = statusHasCustomer(spec.status);

    const lines: SOLine[] = spec.lines.map(([itemIdx, qty], li) => {
      const item = seedItems[itemIdx];
      const readQty = spec.wrongQty?.[li] ?? qty;
      const readPrice = spec.wrongPrice?.[li] ?? item.unitPrice;
      const base = {
        LineNum: li + 1,
        CustomerItemCode: `${customer.cardCode.slice(-2)}-${item.itemCode.replace('-', '')}`,
        ItemCode: spec.status === 'NEED_MAPPING' && li === 1 ? '' : item.itemCode,
        ItemDescription: item.itemName,
        Quantity: readQty,
        UoM: item.uom,
        WarehouseCode: item.defaultWarehouse,
        UnitPrice: readPrice,
        GrossPrice: grossFromUnit(readPrice, item.vatGroup),
        DiscountPercent: 0,
        VatGroup: item.vatGroup,
        LineTotal: 0,
      };
      const lowConfidenceFields: (keyof SOLine)[] = [];
      if (spec.wrongQty?.[li] !== undefined) lowConfidenceFields.push('Quantity');
      if (spec.wrongPrice?.[li] !== undefined) lowConfidenceFields.push('UnitPrice');
      if (!base.ItemCode) lowConfidenceFields.push('ItemCode');
      return { ...base, LineTotal: calcLineTotal(base), lowConfidenceFields };
    });

    // ยอดรวมตามเอกสารต้นฉบับ ใช้จำนวนที่ถูกต้อง
    const originalLines = spec.lines.map(([itemIdx, qty]) => {
      const item = seedItems[itemIdx];
      return { Quantity: qty, UnitPrice: item.unitPrice, GrossPrice: grossFromUnit(item.unitPrice, item.vatGroup), DiscountPercent: 0, VatGroup: item.vatGroup };
    });
    const originalTotal = calcTotals(originalLines, 'EXCLUDE_VAT').grandTotal;

    let soId: string | undefined;
    if (lines.length) {
      soId = `SO-${String(n).padStart(4, '0')}`;
      const totals = calcTotals(lines, 'EXCLUDE_VAT');
      const isCompleted = spec.status === 'COMPLETED';
      const approvedAt = dayjs(uploadedAt).add(1, 'day').toISOString();
      salesOrders.push({
        id: soId,
        documentId: id,
        header: {
          CardCode: spec.status === 'NEED_MAPPING' ? '' : customer.cardCode,
          CardName: customer.cardName,
          NumAtCard: po,
          DocDate: dayjs(uploadedAt).format('YYYY-MM-DD'),
          DocDueDate: dayjs(uploadedAt).add(14, 'day').format('YYYY-MM-DD'),
          TaxDate: dayjs(uploadedAt).format('YYYY-MM-DD'),
          DocCurrency: customer.currency,
          PaymentTerms: customer.paymentTerms,
          Branch: customer.branch,
          ShipToAddress: customer.address,
          Comments: 'สร้างจากเอกสาร PO โดย PASS AI (Mock)',
        },
        lines,
        priceMode: 'EXCLUDE_VAT',
        originalDocumentTotal: originalTotal,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        vatAmount: totals.vatAmount,
        grandTotal: totals.grandTotal,
        netAmount: totals.netAmount,
        headerLowConfidence: spec.headerLowConfidence,
        status: isCompleted ? 'POSTED' : spec.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : spec.status === 'POSTING_UNKNOWN' ? 'APPROVED' : 'DRAFT',
        sapDocEntry: isCompleted ? (docEntry += 7) : undefined,
        sapDocNum: isCompleted ? 26000000 + docEntry : undefined,
        approvedBy: isCompleted || spec.status === 'POSTING_UNKNOWN' ? 'approver' : undefined,
        approvedAt: isCompleted || spec.status === 'POSTING_UNKNOWN' ? approvedAt : undefined,
        approvalType: isCompleted || spec.status === 'POSTING_UNKNOWN' ? 'MANUAL' : undefined,
        postedAt: isCompleted ? dayjs(approvedAt).add(5, 'minute').toISOString() : undefined,
        createdAt: dayjs(uploadedAt).add(3, 'minute').toISOString(),
        updatedAt: dayjs(uploadedAt).add(2, 'hour').toISOString(),
      });
    }

    const isPostApproval = spec.status === 'COMPLETED' || spec.status === 'POSTING_UNKNOWN';
    documents.push({
      id,
      fileName: `${po}.${fileType.toLowerCase()}`,
      fileType,
      fileSize: 180_000 + ((n * 97_331) % 2_400_000),
      sha256: fakeSha(n),
      customerPo: hasCustomer ? po : undefined,
      customerId: hasCustomer ? customer.id : undefined,
      customerName: hasCustomer ? customer.cardName : undefined,
      uploadedBy: spec.uploader,
      uploadedAt,
      status: spec.status,
      processingTimeSec: ['QUEUED', 'PROCESSING'].includes(spec.status) ? undefined : 25 + ((n * 37) % 140),
      aiConfidence: lines.length ? (spec.wrongQty || spec.status === 'NEED_REVIEW' ? 72 : 88 + (n % 11)) : undefined,
      documentTotal: lines.length ? originalTotal : undefined,
      salesOrderId: soId,
      submittedBy: spec.status === 'PENDING_APPROVAL' || isPostApproval ? 'reviewer' : undefined,
      submittedAt: spec.status === 'PENDING_APPROVAL' || isPostApproval ? dayjs(uploadedAt).add(4, 'hour').toISOString() : undefined,
      approvedBy: isPostApproval ? 'approver' : undefined,
      approvedAt: isPostApproval ? dayjs(uploadedAt).add(1, 'day').toISOString() : undefined,
      errorMessage: spec.error,
      // ไฟล์ตัวอย่างใน public/samples (สร้างด้วย scripts/generate-samples.mjs) — ภาพใช้ SVG แทน JPG/PNG
      sampleFileUrl: `${import.meta.env.BASE_URL}samples/${id}.${fileType === 'PDF' ? 'pdf' : 'svg'}`,
    });
  });

  const now = new Date().toISOString();
  const customerMappings: CustomerMapping[] = seedCustomers.map((c, i) => ({
    id: `CMAP-${String(i + 1).padStart(3, '0')}`,
    customerNameFromDocument: c.cardName,
    customerTaxId: c.taxId,
    sapCardCode: c.cardCode,
    sapCardName: c.cardName,
    status: i === 9 ? 'PENDING' : 'ACTIVE',
    updatedBy: 'admin',
    updatedAt: ago(30 - i),
  }));

  const itemMappings: ItemMapping[] = [];
  DOC_SPECS.forEach((spec) => {
    const customer = seedCustomers[spec.customer];
    spec.lines.forEach(([itemIdx], li) => {
      const item = seedItems[itemIdx];
      const code = `${customer.cardCode.slice(-2)}-${item.itemCode.replace('-', '')}`;
      if (itemMappings.some((m) => m.customerItemCode === code)) return;
      const unmapped = spec.status === 'NEED_MAPPING' && li === 1;
      itemMappings.push({
        id: `IMAP-${String(itemMappings.length + 1).padStart(3, '0')}`,
        customerId: customer.id,
        customerName: customer.cardName,
        customerItemCode: code,
        customerItemDescription: item.itemName,
        sapItemCode: unmapped ? '' : item.itemCode,
        sapItemName: unmapped ? '' : item.itemName,
        uom: item.uom,
        conversionFactor: 1,
        status: unmapped ? 'PENDING' : 'ACTIVE',
        updatedBy: 'reviewer',
        updatedAt: ago(20),
      });
    });
  });

  const docById = (n: number) => documents[n - 1];
  const processingJobs: ProcessingJob[] = [
    {
      id: 'JOB-0001', documentId: docById(12).id, jobType: 'AI_EXTRACTION', status: 'RUNNING', retryCount: 0, maxRetry: 3,
      startedAt: dayjs().subtract(2, 'minute').toISOString(),
      logs: [{ at: dayjs().subtract(2, 'minute').toISOString(), level: 'INFO', message: 'เริ่มอ่านเอกสารด้วย AI (Mock)' }],
    },
    {
      id: 'JOB-0002', documentId: docById(13).id, jobType: 'DOCUMENT_QUEUE', status: 'QUEUED', retryCount: 0, maxRetry: 3,
      logs: [{ at: dayjs().subtract(1, 'minute').toISOString(), level: 'INFO', message: 'เพิ่มเอกสารเข้าคิว' }],
    },
    {
      id: 'JOB-0003', documentId: docById(14).id, jobType: 'AI_EXTRACTION', status: 'FAILED', retryCount: 3, maxRetry: 3,
      startedAt: ago(1, 9, 10), completedAt: ago(1, 9, 12), errorMessage: docById(14).errorMessage,
      logs: [
        { at: ago(1, 9, 10), level: 'INFO', message: 'เริ่มอ่านเอกสาร' },
        { at: ago(1, 9, 12), level: 'ERROR', message: 'OCR confidence ต่ำกว่าเกณฑ์ (32%)' },
      ],
    },
    {
      id: 'JOB-0004', documentId: docById(15).id, jobType: 'SAP_POSTING', status: 'POSTING_UNKNOWN', retryCount: 1, maxRetry: 3,
      startedAt: ago(1, 15, 0), completedAt: ago(1, 15, 1), errorMessage: docById(15).errorMessage,
      logs: [
        { at: ago(1, 15, 0), level: 'INFO', message: 'POST /Orders (Mock)' },
        { at: ago(1, 15, 1), level: 'ERROR', message: 'Request timeout หลัง 60 วินาที — ต้องตรวจสอบใน SAP ก่อน Retry' },
      ],
    },
    {
      id: 'JOB-0005', documentId: docById(11).id, jobType: 'MASTER_DATA_MAPPING', status: 'FAILED', retryCount: 1, maxRetry: 3,
      startedAt: ago(1, 11, 0), completedAt: ago(1, 11, 0), errorMessage: 'ไม่พบ Item Mapping สำหรับ Customer Item Code บางรายการ',
      logs: [{ at: ago(1, 11, 0), level: 'WARN', message: 'Item Mapping ไม่ครบ 1 รายการ' }],
    },
    ...documents
      .filter((d) => d.status === 'COMPLETED')
      .map<ProcessingJob>((d, i) => ({
        id: `JOB-${String(i + 6).padStart(4, '0')}`, documentId: d.id, jobType: 'SAP_POSTING', status: 'COMPLETED', retryCount: 0, maxRetry: 3,
        startedAt: d.approvedAt, completedAt: dayjs(d.approvedAt).add(5, 'minute').toISOString(),
        logs: [{ at: d.approvedAt ?? now, level: 'INFO', message: 'สร้าง Sales Order ใน SAP สำเร็จ (Mock)' }],
      })),
  ];

  const auditLogs: AuditLog[] = [];
  const pushLog = (l: Omit<AuditLog, 'id'>) => auditLogs.push({ ...l, id: `LOG-${String(auditLogs.length + 1).padStart(4, '0')}` });
  documents.slice(0, 8).forEach((d) => {
    pushLog({ timestamp: d.uploadedAt, username: d.uploadedBy, action: 'UPLOAD', documentId: d.id, newValue: d.fileName, result: 'SUCCESS' });
    pushLog({ timestamp: dayjs(d.uploadedAt).add(1, 'minute').toISOString(), username: 'system', action: 'AI_EXTRACT', documentId: d.id, result: 'SUCCESS', remark: `Confidence ${d.aiConfidence ?? '-'}%` });
  });
  pushLog({ timestamp: ago(4, 14), username: 'reviewer', action: 'EDIT', documentId: docById(7).id, fieldName: 'DocDueDate', oldValue: dayjs().subtract(4, 'day').format('YYYY-MM-DD'), newValue: dayjs().add(10, 'day').format('YYYY-MM-DD'), result: 'SUCCESS' });
  // ประวัติการอนุมัติให้ตรงกับข้อมูลในเอกสาร
  documents.forEach((d) => {
    if (d.submittedAt) pushLog({ timestamp: d.submittedAt, username: d.submittedBy ?? 'reviewer', action: 'SUBMIT', documentId: d.id, result: 'SUCCESS' });
    if (d.approvedAt) pushLog({ timestamp: d.approvedAt, username: d.approvedBy ?? 'approver', action: 'APPROVE', documentId: d.id, result: 'SUCCESS' });
    if (d.status === 'COMPLETED')
      pushLog({ timestamp: dayjs(d.approvedAt).add(5, 'minute').toISOString(), username: 'system', action: 'POST_SAP', documentId: d.id, result: 'SUCCESS', remark: 'สร้าง SO ใน SAP (Mock)' });
  });
  pushLog({ timestamp: ago(1, 9, 12), username: 'system', action: 'AI_EXTRACT', documentId: docById(14).id, result: 'FAILED', remark: docById(14).errorMessage });
  pushLog({ timestamp: ago(1, 15, 1), username: 'system', action: 'POST_SAP', documentId: docById(15).id, result: 'WARNING', remark: 'POSTING_UNKNOWN' });
  auditLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const notifications: AppNotification[] = [
    { id: 'NTF-1', type: 'WARNING', title: 'มีเอกสารรออนุมัติ 2 รายการ', description: 'โปรดตรวจสอบที่ Approval Center', createdAt: ago(0, 9), read: false, link: '/approval' },
    { id: 'NTF-2', type: 'ERROR', title: 'SAP Posting ไม่ทราบผล', description: `${docById(15).id} ต้องตรวจสอบใน SAP ก่อน Retry`, createdAt: ago(1, 15, 2), read: false, link: '/admin/processing' },
    { id: 'NTF-3', type: 'ERROR', title: 'AI อ่านเอกสารไม่สำเร็จ', description: `${docById(14).id} ความละเอียดภาพต่ำ`, createdAt: ago(1, 9, 12), read: false, link: '/admin/processing' },
    { id: 'NTF-4', type: 'SUCCESS', title: 'สร้าง Sales Order สำเร็จ', description: `${docById(6).id} ส่งเข้า SAP แล้ว (Mock)`, createdAt: ago(5, 16, 5), read: true, link: '/sales-orders' },
  ];

  return {
    version: DB_VERSION,
    seededAt: now,
    customers: seedCustomers,
    items: seedItems,
    users: seedUsers.map((u, i) => ({ ...u, lastLogin: i === 4 ? ago(40) : ago(i, 8, 30) })),
    documents,
    salesOrders,
    customerMappings,
    itemMappings,
    mappingHistory: [],
    processingJobs,
    auditLogs,
    notifications,
    settings: seedSettings,
    simulation: { postingOutcome: 'COMPLETED' },
  };
};
