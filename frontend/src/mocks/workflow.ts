import dayjs from 'dayjs';
import type { AppNotification, AuditLog, PoDocument, ProcessingJob, SalesOrder, SOLine } from '@/types';
import { AUTO_APPROVER } from '@/constants/approval';
import { EDITABLE_STATUSES } from '@/constants/status';
import { customerMappingFor, itemMappingFor } from '@/utils/mapping';
import { calcLineTotal, calcTotals, grossFromUnit, round4 } from '@/utils/so-calc';
import { genId } from '@/utils/id';
import { hasValidationError, validateSalesOrder, type ValidationContext } from '@/utils/so-validation';
import type { MockDb } from './db-types';
import { mockStore } from './store';

/**
 * ตัวจำลอง Background Processing (แทน Backend/Worker จริง)
 * Upload → AI Extraction → PENDING_REVIEW และ APPROVED → Posting Queue → COMPLETED / ERROR / POSTING_UNKNOWN
 * ทุกฟังก์ชันแก้ไข draft ของ Shared Mock Store ภายใน mockStore.update ครั้งเดียว
 */

const QUEUE_MS = 3000;
const RUN_MS = 3500;
const MAX_NOTIFICATIONS = 30;

const nowIso = () => new Date().toISOString();
const after = (ms: number) => new Date(Date.now() + ms).toISOString();

export const pushAudit = (db: MockDb, log: Omit<AuditLog, 'id' | 'timestamp'>) => {
  db.auditLogs.unshift({ id: genId('LOG'), timestamp: nowIso(), ...log });
};

export const pushNotification = (db: MockDb, n: Pick<AppNotification, 'type' | 'title' | 'description' | 'link'>) => {
  if (n.type === 'ERROR' && !db.settings.notification.notifyOnError) return;
  db.notifications.unshift({ id: genId('NTF'), createdAt: nowIso(), read: false, ...n });
  db.notifications.length = Math.min(db.notifications.length, MAX_NOTIFICATIONS);
};

const log = (job: ProcessingJob, level: ProcessingJob['logs'][number]['level'], message: string) => {
  job.logs.push({ at: nowIso(), level, message });
};

export const contextOf = (db: MockDb): ValidationContext => ({
  customers: db.customers,
  items: db.items,
  customerMappings: db.customerMappings,
  itemMappings: db.itemMappings,
  documents: db.documents,
  salesOrders: db.salesOrders,
});

const addJob = (db: MockDb, documentId: string, jobType: ProcessingJob['jobType'], message: string): ProcessingJob => {
  const n = db.processingJobs.reduce((m, j) => Math.max(m, Number(j.id.slice(4)) || 0), 0) + 1;
  const job: ProcessingJob = {
    id: `JOB-${String(n).padStart(4, '0')}`,
    documentId,
    jobType,
    status: 'QUEUED',
    retryCount: 0,
    maxRetry: db.settings.retry.maxRetryCount,
    logs: [{ at: nowIso(), level: 'INFO', message }],
    nextAt: after(QUEUE_MS),
  };
  // งานใหม่อยู่บนสุดเสมอ → งานแรกที่พบของเอกสารคืองานล่าสุด
  db.processingJobs.unshift(job);
  return job;
};

export const enqueueDocument = (db: MockDb, documentId: string) => addJob(db, documentId, 'DOCUMENT_QUEUE', 'เพิ่มเอกสารเข้าคิว');

const enqueuePosting = (db: MockDb, documentId: string) => addJob(db, documentId, 'SAP_POSTING', 'เข้าสู่ Posting Queue (Mock)');

/** อนุมัติ SO (ทั้งแบบผู้อนุมัติและอัตโนมัติ) เก็บ Snapshot แล้วเข้า Posting Queue */
export const approveAndEnqueue = (db: MockDb, documentId: string, type: 'MANUAL' | 'AUTO', username: string, remark?: string) => {
  const doc = db.documents.find((d) => d.id === documentId);
  const so = db.salesOrders.find((s) => s.documentId === documentId);
  if (!doc || !so) throw new Error(`ไม่พบ Sales Order ของเอกสาร: ${documentId}`);
  const at = nowIso();
  const approvedBy = type === 'AUTO' ? AUTO_APPROVER : username;
  Object.assign(so, {
    status: 'APPROVED',
    approvedBy,
    approvedAt: at,
    approvalType: type,
    confirmedBy: type === 'AUTO' ? username : undefined,
    updatedAt: at,
    approvalSnapshot: {
      at,
      by: approvedBy,
      header: { ...so.header },
      lines: so.lines.map((l) => ({ ...l })),
      priceMode: so.priceMode,
      grandTotal: so.grandTotal,
    },
  } satisfies Partial<SalesOrder>);
  Object.assign(doc, { status: 'APPROVED', approvedBy, approvedAt: at, errorMessage: undefined, returnReason: undefined } satisfies Partial<PoDocument>);
  pushAudit(db, { username, action: type === 'AUTO' ? 'AUTO_APPROVED' : 'APPROVE', documentId, newValue: `Grand Total ${so.grandTotal}`, result: 'SUCCESS', remark });
  enqueuePosting(db, documentId);
};

/* -------------------------------- Retry --------------------------------- */

export const retryBlockedReason = (db: MockDb, job: ProcessingJob): string | undefined => {
  if (job.status === 'CANCELLED' || db.documents.find((d) => d.id === job.documentId)?.status === 'CANCELLED') return 'เอกสารถูกยกเลิกแล้ว Retry ไม่ได้';
  if (job.status === 'POSTING_UNKNOWN') return 'POSTING_UNKNOWN ห้าม Retry โดยตรง ต้องตรวจสอบผลการสร้าง SO ใน SAP ก่อน';
  if (job.status !== 'FAILED') return 'Retry ได้เฉพาะงานที่ล้มเหลว';
  if (db.processingJobs.find((j) => j.documentId === job.documentId)?.id !== job.id) return 'มีงานใหม่กว่าของเอกสารนี้แล้ว';
  const doc = db.documents.find((d) => d.id === job.documentId);
  if (!doc) return 'ไม่พบเอกสาร';
  if (job.jobType === 'SAP_POSTING') {
    const so = db.salesOrders.find((s) => s.documentId === job.documentId);
    if (doc.status !== 'ERROR' || so?.status !== 'FAILED') return 'เอกสารถูกส่งกลับแก้ไข ต้องตรวจสอบและอนุมัติใหม่ก่อนส่ง SAP';
  } else if (!['ERROR', 'RETRY_WAIT', 'NEED_MAPPING'].includes(doc.status)) {
    return `เอกสารอยู่สถานะ ${doc.status} แล้ว ไม่ต้อง Retry`;
  }
  const max = db.settings.retry.maxRetryCount;
  if (job.retryCount >= max) return `Retry ครบจำนวนสูงสุดแล้ว (${job.retryCount}/${max}) Admin เพิ่มจำนวนได้ที่ Settings → Retry Policy`;
  return undefined;
};

export const retryJob = (db: MockDb, jobId: string, username: string) => {
  const job = db.processingJobs.find((j) => j.id === jobId);
  if (!job) throw new Error(`ไม่พบ Job: ${jobId}`);
  const blocked = retryBlockedReason(db, job);
  if (blocked) throw new Error(blocked);
  const doc = db.documents.find((d) => d.id === job.documentId)!;
  Object.assign(job, {
    status: 'QUEUED',
    retryCount: job.retryCount + 1,
    errorMessage: undefined,
    startedAt: undefined,
    completedAt: undefined,
    nextAt: after(QUEUE_MS),
  } satisfies Partial<ProcessingJob>);
  log(job, 'INFO', `สั่ง Retry โดย ${username}`);
  doc.errorMessage = undefined;
  if (job.jobType === 'SAP_POSTING') {
    doc.status = 'APPROVED';
    db.salesOrders.find((s) => s.documentId === doc.id)!.status = 'APPROVED';
  } else {
    doc.status = 'QUEUED';
  }
  pushAudit(db, { username, action: 'RETRY', documentId: doc.id, result: 'SUCCESS', remark: job.id });
};

/* ------------------------------ SAP Posting ------------------------------ */

const completeJob = (job: ProcessingJob, message: string) => {
  Object.assign(job, { status: 'COMPLETED', completedAt: nowIso(), errorMessage: undefined, nextAt: undefined } satisfies Partial<ProcessingJob>);
  log(job, 'INFO', message);
};

const failJob = (job: ProcessingJob, status: 'FAILED' | 'POSTING_UNKNOWN', message: string) => {
  Object.assign(job, { status, completedAt: nowIso(), errorMessage: message, nextAt: undefined } satisfies Partial<ProcessingJob>);
  log(job, 'ERROR', message);
};

const markPosted = (db: MockDb, job: ProcessingJob, doc: PoDocument, so: SalesOrder) => {
  const next = (key: 'sapDocEntry' | 'sapDocNum', base: number) => db.salesOrders.reduce((m, s) => Math.max(m, s[key] ?? 0), base) + 1;
  // กันสร้าง SO ซ้ำ: ถ้ามีเลข SAP อยู่แล้วให้ใช้เลขเดิม
  so.sapDocEntry ??= next('sapDocEntry', 1000);
  so.sapDocNum ??= next('sapDocNum', 26000000);
  so.status = 'POSTED';
  so.postedAt = nowIso();
  doc.status = 'COMPLETED';
  doc.errorMessage = undefined;
  completeJob(job, `สร้าง Sales Order ใน SAP สำเร็จ (Mock) DocEntry ${so.sapDocEntry} / DocNum ${so.sapDocNum}`);
};

const finishPosting = (db: MockDb, job: ProcessingJob, doc: PoDocument) => {
  const so = db.salesOrders.find((s) => s.documentId === doc.id);
  if (!so) {
    failJob(job, 'FAILED', 'ไม่พบ Sales Order ของเอกสาร');
    doc.status = 'ERROR';
    doc.errorMessage = job.errorMessage;
    return;
  }

  // Final Validation + Duplicate Check ก่อนสร้าง SO
  const results = validateSalesOrder(so, contextOf(db));
  if (hasValidationError(results)) {
    const errors = results.filter((r) => r.level === 'ERROR').map((r) => r.message);
    const message = `Final Validation ไม่ผ่าน: ${errors.join('; ')}`;
    failJob(job, 'FAILED', message);
    so.status = 'DRAFT';
    so.lastValidation = { at: nowIso(), by: 'system', results };
    Object.assign(doc, { status: 'NEED_REVIEW', errorMessage: message, returnReason: message } satisfies Partial<PoDocument>);
    pushAudit(db, { username: 'system', action: 'POST_SAP', documentId: doc.id, result: 'FAILED', remark: message });
    pushNotification(db, { type: 'ERROR', title: 'Final Validation ไม่ผ่าน', description: `${doc.id} ถูกส่งกลับไป SO Review`, link: '/admin/processing' });
    return;
  }
  log(job, 'INFO', 'Final Validation และ Duplicate Check ผ่าน');
  log(job, 'INFO', 'POST /Orders (Mock)');

  const outcome = db.simulation.postingOutcome;
  if (outcome === 'COMPLETED') {
    markPosted(db, job, doc, so);
    pushAudit(db, { username: 'system', action: 'POST_SAP', documentId: doc.id, result: 'SUCCESS', newValue: `DocNum ${so.sapDocNum}`, remark: 'สร้าง SO ใน SAP (Mock)' });
    pushNotification(db, { type: 'SUCCESS', title: 'สร้าง Sales Order สำเร็จ', description: `${doc.id} → DocNum ${so.sapDocNum} (Mock)`, link: '/sales-orders' });
    return;
  }

  const unknown = outcome === 'POSTING_UNKNOWN';
  const message = unknown
    ? 'SAP Service Layer Timeout — ไม่ทราบผลการสร้าง Sales Order'
    : 'SAP Service Layer ตอบกลับ Error -5002 (Mock) ไม่ได้สร้าง Sales Order';
  failJob(job, unknown ? 'POSTING_UNKNOWN' : 'FAILED', message);
  if (!unknown) so.status = 'FAILED';
  doc.status = unknown ? 'POSTING_UNKNOWN' : 'ERROR';
  doc.errorMessage = message;
  pushAudit(db, { username: 'system', action: 'POST_SAP', documentId: doc.id, result: unknown ? 'WARNING' : 'FAILED', remark: message });
  pushNotification(db, {
    type: 'ERROR',
    title: unknown ? 'SAP Posting ไม่ทราบผล' : 'SAP Posting ล้มเหลว',
    description: unknown ? `${doc.id} ต้องตรวจสอบใน SAP ก่อน Retry` : `${doc.id} ส่งเข้า SAP ไม่สำเร็จ`,
    link: '/admin/processing',
  });
};

/** บันทึกผลที่ผู้ใช้ตรวจพบใน SAP สำหรับงาน POSTING_UNKNOWN */
export const resolveUnknown = (db: MockDb, jobId: string, foundInSap: boolean, username: string) => {
  const job = db.processingJobs.find((j) => j.id === jobId);
  const doc = db.documents.find((d) => d.id === job?.documentId);
  const so = db.salesOrders.find((s) => s.documentId === job?.documentId);
  if (!job || !doc || !so) throw new Error(`ไม่พบข้อมูลของ Job: ${jobId}`);
  if (job.status !== 'POSTING_UNKNOWN') throw new Error('ตรวจสอบผลได้เฉพาะงานสถานะ POSTING_UNKNOWN');
  log(job, 'INFO', `${username} ตรวจสอบใน SAP: ${foundInSap ? 'พบ Sales Order แล้ว' : 'ไม่พบ Sales Order'}`);
  if (foundInSap) {
    markPosted(db, job, doc, so);
  } else {
    failJob(job, 'FAILED', 'ตรวจสอบแล้วไม่พบ Sales Order ใน SAP — Retry ได้หากยังไม่ครบจำนวนสูงสุด');
    so.status = 'FAILED';
    doc.status = 'ERROR';
    doc.errorMessage = job.errorMessage;
  }
  pushAudit(db, {
    username,
    action: 'VERIFY_SAP',
    documentId: doc.id,
    result: foundInSap ? 'SUCCESS' : 'WARNING',
    oldValue: 'POSTING_UNKNOWN',
    newValue: foundInSap ? `COMPLETED (DocNum ${so.sapDocNum})` : 'ไม่พบ SO ใน SAP',
    remark: jobId,
  });
};

/* ----------------------------- AI Processing ----------------------------- */

/** สร้าง SO จำลองให้เอกสารที่อัปโหลด — ใช้ลูกค้า/สินค้าจาก Mapping ที่ Active ไม่ได้อ่านจากไฟล์จริง */
const extractMockSo = (db: MockDb, doc: PoDocument): boolean => {
  const seq = Number(doc.id.split('-').pop()) || db.documents.length;
  const activeMappings = db.customerMappings.filter((m) => m.status === 'ACTIVE');
  const usable = db.itemMappings.filter((m) => m.status === 'ACTIVE' && db.items.some((i) => i.itemCode === m.sapItemCode));
  const customers = db.customers.filter((c) => activeMappings.some((m) => m.sapCardCode === c.cardCode) && usable.some((m) => m.customerId === c.id));
  if (!customers.length) return false;

  const customer = customers[seq % customers.length];
  const lines: SOLine[] = usable
    .filter((m) => m.customerId === customer.id)
    .slice(0, 3)
    .map((m, i) => {
      const item = db.items.find((x) => x.itemCode === m.sapItemCode)!;
      const base = {
        LineNum: i + 1,
        CustomerItemCode: m.customerItemCode,
        ItemCode: item.itemCode,
        ItemDescription: item.itemName,
        Quantity: 5 * (i + 1) + (seq % 5),
        UoM: item.uom,
        WarehouseCode: item.defaultWarehouse,
        UnitPrice: item.unitPrice,
        GrossPrice: grossFromUnit(item.unitPrice, item.vatGroup),
        DiscountPercent: 0,
        VatGroup: item.vatGroup,
        LineTotal: 0,
      };
      return { ...base, LineTotal: calcLineTotal(base) };
    });
  const t = calcTotals(lines, 'EXCLUDE_VAT');
  const po = `PO-${customer.cardCode.slice(1)}-${2600 + seq}`;
  const today = dayjs();
  const so: SalesOrder = {
    id: `SO-${String(seq).padStart(4, '0')}`,
    documentId: doc.id,
    header: {
      CardCode: customer.cardCode,
      CardName: customer.cardName,
      NumAtCard: po,
      DocDate: today.format('YYYY-MM-DD'),
      DocDueDate: today.add(14, 'day').format('YYYY-MM-DD'),
      TaxDate: today.format('YYYY-MM-DD'),
      DocCurrency: customer.currency,
      PaymentTerms: customer.paymentTerms,
      Branch: customer.branch,
      ShipToAddress: customer.address,
      Comments: 'ข้อมูลจำลอง — ไม่ได้อ่านจากไฟล์ที่อัปโหลดจริง',
    },
    lines,
    priceMode: 'EXCLUDE_VAT',
    originalDocumentTotal: t.grandTotal,
    subtotal: t.subtotal,
    discountAmount: t.discountAmount,
    netAmount: t.netAmount,
    vatAmount: t.vatAmount,
    grandTotal: t.grandTotal,
    status: 'DRAFT',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.salesOrders.push(so);
  Object.assign(doc, {
    customerPo: po,
    customerId: customer.id,
    customerName: activeMappings.find((m) => m.sapCardCode === customer.cardCode)!.customerNameFromDocument,
    documentTotal: t.grandTotal,
    salesOrderId: so.id,
    aiConfidence: 96,
  } satisfies Partial<PoDocument>);
  return true;
};

const finishExtraction = (db: MockDb, job: ProcessingJob, doc: PoDocument) => {
  const hasSo = db.salesOrders.some((s) => s.documentId === doc.id);
  if (!hasSo && !extractMockSo(db, doc)) {
    failJob(job, 'FAILED', 'ไม่มี Mapping ที่ Active สำหรับสร้างข้อมูลจำลอง');
    doc.status = 'ERROR';
    doc.errorMessage = job.errorMessage;
    return;
  }
  doc.status = 'PENDING_REVIEW';
  doc.processingTimeSec = Math.max(1, dayjs().diff(dayjs(job.startedAt), 'second'));
  completeJob(job, 'อ่านเอกสาร จับคู่ Master Data และตรวจสอบเบื้องต้นสำเร็จ (Mock)');
  pushAudit(db, { username: 'system', action: 'AI_EXTRACT', documentId: doc.id, result: 'SUCCESS', remark: `Confidence ${doc.aiConfidence ?? '-'}% (Mock)` });
};

/**
 * เติม CardCode / ItemCode ที่ยังว่างจาก Mapping ที่ Active (ไม่ทับค่าที่มีอยู่แล้ว)
 * จำนวนและราคาถูกแปลงเป็นหน่วยของ SAP ด้วย Conversion Factor
 * @returns filled = มีการเติมค่า, complete = จับคู่ครบทุกรายการ
 */
const applyMappings = (db: MockDb, doc: PoDocument, so: SalesOrder): { filled: boolean; complete: boolean } => {
  let filled = false;
  if (!so.header.CardCode) {
    const m = customerMappingFor(db.customerMappings, doc.customerName ?? so.header.CardName);
    const customer = m?.status === 'ACTIVE' ? db.customers.find((c) => c.cardCode === m.sapCardCode) : undefined;
    if (customer) {
      Object.assign(so.header, { CardCode: customer.cardCode, CardName: customer.cardName, PaymentTerms: customer.paymentTerms });
      doc.customerId = customer.id;
      filled = true;
    }
  }
  const customerId = db.customers.find((c) => c.cardCode === so.header.CardCode)?.id ?? doc.customerId;
  so.lines.forEach((l) => {
    if (l.ItemCode) return;
    const m = itemMappingFor(db.itemMappings, customerId, l.CustomerItemCode);
    const item = m?.status === 'ACTIVE' ? db.items.find((i) => i.itemCode === m.sapItemCode) : undefined;
    if (!m || !item) return;
    const converted = m.conversionFactor !== 1;
    const unitPrice = converted ? round4(l.UnitPrice / m.conversionFactor) : l.UnitPrice;
    Object.assign(l, {
      ItemCode: item.itemCode,
      ItemDescription: item.itemName,
      Quantity: converted ? round4(l.Quantity * m.conversionFactor) : l.Quantity,
      UoM: item.uom,
      WarehouseCode: l.WarehouseCode || item.defaultWarehouse,
      UnitPrice: unitPrice,
      GrossPrice: converted ? round4(l.GrossPrice / m.conversionFactor) : l.GrossPrice,
      lowConfidenceFields: l.lowConfidenceFields?.filter((f) => f !== 'ItemCode'),
    } satisfies Partial<SOLine>);
    l.LineTotal = calcLineTotal(l, so.priceMode);
    filled = true;
  });
  if (filled) Object.assign(so, calcTotals(so.lines, so.priceMode), { updatedAt: nowIso() });
  return { filled, complete: !!so.header.CardCode && so.lines.length > 0 && so.lines.every((l) => l.ItemCode) };
};

const finishMapping = (db: MockDb, job: ProcessingJob, doc: PoDocument) => {
  const so = db.salesOrders.find((s) => s.documentId === doc.id);
  const ok = !!so && applyMappings(db, doc, so).complete;
  doc.status = ok ? 'PENDING_REVIEW' : 'NEED_MAPPING';
  if (ok) completeJob(job, 'จับคู่ Master Data ครบแล้ว');
  else failJob(job, 'FAILED', 'ยังไม่พบ Customer/Item Mapping ที่ Active ครบทุกรายการ');
  pushAudit(db, { username: 'system', action: 'MAPPING', documentId: doc.id, result: ok ? 'SUCCESS' : 'FAILED', remark: job.id });
};

/**
 * เรียกหลัง Mapping เปลี่ยน: จับคู่เอกสารที่ยังแก้ไขได้ใหม่ และล้างผล Validation เดิมที่อ้างอิง Mapping เก่า
 * @returns Document ID ที่จับคู่ครบและย้ายจาก NEED_MAPPING เป็น PENDING_REVIEW
 */
export const refreshMappings = (db: MockDb): string[] => {
  const completed: string[] = [];
  db.documents.forEach((doc) => {
    if (!EDITABLE_STATUSES.includes(doc.status)) return;
    const so = db.salesOrders.find((s) => s.documentId === doc.id);
    if (!so) return;
    so.lastValidation = undefined;
    const { filled, complete } = applyMappings(db, doc, so);
    if (doc.status === 'NEED_MAPPING' && complete) {
      doc.status = 'PENDING_REVIEW';
      doc.errorMessage = undefined;
      const job = db.processingJobs.find((j) => j.documentId === doc.id);
      if (job?.jobType === 'MASTER_DATA_MAPPING' && job.status === 'FAILED') completeJob(job, 'จับคู่ Master Data ครบแล้วหลังแก้ไข Mapping');
      pushAudit(db, { username: 'system', action: 'MAPPING', documentId: doc.id, fieldName: 'Status', oldValue: 'NEED_MAPPING', newValue: 'PENDING_REVIEW', result: 'SUCCESS' });
      pushNotification(db, { type: 'SUCCESS', title: 'จับคู่ Master Data ครบแล้ว', description: `${doc.id} พร้อมตรวจสอบ`, link: `/review/${doc.id}` });
      completed.push(doc.id);
    } else if (filled) {
      pushAudit(db, { username: 'system', action: 'MAPPING', documentId: doc.id, result: complete ? 'SUCCESS' : 'WARNING', remark: complete ? 'จับคู่ Master Data ครบแล้ว' : 'จับคู่ได้บางรายการ' });
    }
  });
  return completed;
};

/* --------------------------------- Tick ---------------------------------- */

/** งานของเอกสารที่ถูกยกเลิกเป็น CANCELLED เหมือน Backend (OC-10) งานที่ไม่มี nextAt จะไม่ถูกตัวจำลองหยิบอีก */
const cancelJob = (job: ProcessingJob, message: string) => {
  Object.assign(job, { status: 'CANCELLED', completedAt: nowIso(), errorMessage: message, nextAt: undefined } satisfies Partial<ProcessingJob>);
  log(job, 'WARN', message);
};

/** ยกเลิกงานที่ค้างของเอกสาร (QUEUED, RUNNING, RETRY_WAIT → CANCELLED) */
export const cancelDocumentJobs = (db: MockDb, documentId: string, message: string): number => {
  const active = db.processingJobs.filter((j) => j.documentId === documentId && ['QUEUED', 'RUNNING', 'RETRY_WAIT'].includes(j.status));
  active.forEach((j) => cancelJob(j, message));
  return active.length;
};

const step = (db: MockDb, job: ProcessingJob) => {
  const doc = db.documents.find((d) => d.id === job.documentId);
  if (!doc) {
    failJob(job, 'FAILED', 'ไม่พบเอกสาร');
    return;
  }
  // กันอีกชั้น: เอกสารที่ยกเลิกแล้วไม่ทำงานต่อ
  if (doc.status === 'CANCELLED') {
    cancelJob(job, 'เอกสารถูกยกเลิกแล้ว');
    return;
  }
  if (job.status === 'QUEUED') {
    job.startedAt = nowIso();
    if (job.jobType === 'DOCUMENT_QUEUE') {
      completeJob(job, 'ส่งต่อให้ AI Processing');
      const ai = addJob(db, doc.id, 'AI_EXTRACTION', 'เริ่มอ่านเอกสารด้วย AI (Mock)');
      Object.assign(ai, { status: 'RUNNING', startedAt: nowIso(), nextAt: after(RUN_MS) } satisfies Partial<ProcessingJob>);
      doc.status = 'PROCESSING';
      return;
    }
    const posting = job.jobType === 'SAP_POSTING';
    job.status = 'RUNNING';
    job.nextAt = after(RUN_MS);
    doc.status = posting ? 'POSTING' : 'PROCESSING';
    log(job, 'INFO', posting ? 'เริ่ม Final Validation ก่อนส่ง SAP' : 'เริ่มประมวลผล');
    return;
  }
  if (job.jobType === 'SAP_POSTING') finishPosting(db, job, doc);
  else if (job.jobType === 'MASTER_DATA_MAPPING') finishMapping(db, job, doc);
  else finishExtraction(db, job, doc);
};

/** เดินงานที่ถึงเวลาแล้ว 1 ขั้น — ไม่เขียน Store ถ้าไม่มีงานถึงเวลา */
export const runDueJobs = () => {
  const now = nowIso();
  const due = mockStore
    .get()
    .processingJobs.filter((j) => j.nextAt && j.nextAt <= now)
    .map((j) => j.id);
  if (!due.length) return;
  mockStore.update((db) => {
    due.forEach((id) => {
      const job = db.processingJobs.find((j) => j.id === id);
      if (job) step(db, job);
    });
  });
};
