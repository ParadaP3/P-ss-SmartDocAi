import dayjs from 'dayjs';
import type { AuthUser, DocumentQuery, Paginated, PoDocument, UploadDocumentRequest } from '@/types';
import { ADMIN_CANCELLABLE_STATUSES, HIDDEN_BY_DEFAULT_STATUSES, REUPLOADABLE_STATUSES, SALES_CANCELLABLE_STATUSES } from '@/constants/status';
import { mockStore } from '@/mocks/store';
import { cancelDocumentJobs, enqueueDocument, pushAudit, retryBlockedReason, retryJob } from '@/mocks/workflow';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, currentUsername, delay, notFound, paginate } from './mock-utils';
import { loadSession } from './session';

const RETRYABLE = ['ERROR', 'RETRY_WAIT', 'NEED_MAPPING'];
const UPLOAD_TIMEOUT_MS = 120_000;

/** Object URL ของไฟล์ที่อัปโหลดในเซสชันนี้ (เก็บในหน่วยความจำเท่านั้น ไม่ลง LocalStorage) */
const localFileUrls = new Map<string, string>();

export const documentService = {
  async list(q: DocumentQuery = {}): Promise<Paginated<PoDocument>> {
    if (!USE_MOCK) return unwrap(http.get('/documents', { params: q }));
    await delay();
    let rows = [...mockStore.get().documents];
    // ไม่ระบุสถานะ = ซ่อน CANCELLED (เหมือน Backend)
    if (q.status?.length) rows = rows.filter((d) => q.status!.includes(d.status));
    else rows = rows.filter((d) => !HIDDEN_BY_DEFAULT_STATUSES.includes(d.status));
    if (q.customerId) rows = rows.filter((d) => d.customerId === q.customerId);
    if (q.from) rows = rows.filter((d) => !dayjs(d.uploadedAt).isBefore(dayjs(q.from), 'day'));
    if (q.to) rows = rows.filter((d) => !dayjs(d.uploadedAt).isAfter(dayjs(q.to), 'day'));
    if (q.search) {
      const s = q.search.toLowerCase();
      rows = rows.filter((d) => [d.id, d.fileName, d.customerPo, d.customerName].some((v) => v?.toLowerCase().includes(s)));
    }
    rows.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    return paginate(rows, q.page, q.pageSize ?? 1000);
  },

  async get(id: string): Promise<PoDocument> {
    if (!USE_MOCK) return unwrap(http.get(`/documents/${id}`));
    await delay(150);
    const doc = mockStore.get().documents.find((d) => d.id === id);
    if (!doc) throw notFound('เอกสาร', id);
    return doc;
  },

  /**
   * หาเอกสารที่ไฟล์ซ้ำ: เอกสารที่ยังมีผลก่อน ถ้าไม่มีจึงคืนเอกสาร REJECTED หรือ CANCELLED (อัปโหลดซ้ำได้แต่ต้องเตือน)
   * Backend: ถ้าเป็นเอกสารของคนอื่นที่ Sales ไม่มีสิทธิ์เห็น จะได้เฉพาะ id และ status
   */
  async findBySha256(sha256: string): Promise<Pick<PoDocument, 'id' | 'status'> | undefined> {
    if (!USE_MOCK) return (await unwrap<PoDocument | null>(http.get('/documents/by-hash', { params: { sha256 } }))) ?? undefined;
    const same = mockStore.get().documents.filter((d) => d.sha256 === sha256);
    return same.find((d) => !REUPLOADABLE_STATUSES.includes(d.status)) ?? same[0];
  },

  /** Mock Upload: สร้างรายการเอกสารสถานะ QUEUED (ไม่เก็บไฟล์จริงใน LocalStorage) */
  async upload(req: UploadDocumentRequest, file?: File): Promise<PoDocument> {
    if (!USE_MOCK) {
      if (!file) return unwrap(http.post('/documents', req));
      const form = new FormData();
      form.append('sha256', req.sha256);
      form.append('file', file);
      // ไฟล์ 20 MB บนเครือข่ายช้าใช้เวลาเกิน 30 วินาทีได้ (API_CONTRACT.md ข้อ 5 #16)
      return unwrap(http.post('/documents', form, { timeout: UPLOAD_TIMEOUT_MS }));
    }
    await delay(400);
    const db = mockStore.get();
    const seq = db.documents.length + 1;
    const doc: PoDocument = {
      id: `DOC-${dayjs().year()}-${String(seq).padStart(4, '0')}`,
      fileName: req.fileName,
      fileType: req.fileType.toUpperCase() as PoDocument['fileType'],
      fileSize: req.fileSize,
      sha256: req.sha256,
      uploadedBy: currentUsername(),
      uploadedAt: new Date().toISOString(),
      status: 'QUEUED',
    };
    if (file) localFileUrls.set(doc.id, URL.createObjectURL(file));
    mockStore.update((d) => {
      d.documents.unshift(doc);
      enqueueDocument(d, doc.id);
    });
    addAudit({ action: 'UPLOAD', documentId: doc.id, newValue: doc.fileName, result: 'SUCCESS' });
    return doc;
  },

  /** Mock: URL ของไฟล์ที่อัปโหลดในเซสชันนี้ หรือไฟล์ตัวอย่าง (Backend จริงใช้ loadFileUrl) */
  fileUrl: (doc: PoDocument): string | undefined => localFileUrls.get(doc.id) ?? doc.sampleFileUrl,

  /** มีไฟล์ให้เปิดไหม: Backend จริงเก็บไฟล์ทุกเอกสารใน SQL Server, Mock มีเฉพาะไฟล์ตัวอย่างหรือที่อัปโหลดในเซสชันนี้ */
  hasFile: (doc: PoDocument): boolean => !USE_MOCK || !!documentService.fileUrl(doc),

  /**
   * URL สำหรับแสดงไฟล์ต้นฉบับ
   * Backend จริง: โหลดผ่าน axios เป็น Blob เพราะต้องแนบ Bearer token แล้วสร้าง Object URL
   * (ผู้เรียกต้อง URL.revokeObjectURL เมื่อ revoke = true) Backend ตรวจสิทธิ์ดูเอกสารก่อนส่งไฟล์
   */
  async loadFileUrl(doc: PoDocument): Promise<{ url?: string; revoke: boolean }> {
    if (USE_MOCK) return { url: documentService.fileUrl(doc), revoke: false };
    const res = await http.get<Blob>(`/documents/${encodeURIComponent(doc.id)}/file`, { responseType: 'blob', timeout: UPLOAD_TIMEOUT_MS });
    return { url: URL.createObjectURL(res.data), revoke: true };
  },

  /** เหตุผลที่ Retry ไม่ได้ (ไม่มีค่า = Retry ได้) */
  retryBlockedReason(doc: PoDocument): string | undefined {
    if (!RETRYABLE.includes(doc.status)) return `Retry ได้เฉพาะสถานะ ${RETRYABLE.join(', ')}`;
    if (!USE_MOCK) return undefined;
    const db = mockStore.get();
    const job = db.processingJobs.find((j) => j.documentId === doc.id);
    return job?.status === 'FAILED' ? retryBlockedReason(db, job) : undefined;
  },

  /**
   * เหตุผลที่ผู้ใช้คนนี้ยกเลิกเอกสารไม่ได้ (ไม่มีค่า = ยกเลิกได้) ใช้ซ่อน/ปิดปุ่ม Backend ตรวจซ้ำเสมอ
   * Sales: ของตัวเองที่ QUEUED, Admin: ยังไม่อนุมัติและยังไม่ส่ง SAP, Reviewer/Approver: ไม่มีสิทธิ์
   */
  cancelBlockedReason(doc: PoDocument, user: Pick<AuthUser, 'role' | 'username'> | undefined): string | undefined {
    if (user?.role === 'ADMIN') {
      if (doc.status === 'CANCELLED') return 'เอกสารนี้ถูกยกเลิกแล้ว';
      if (!ADMIN_CANCELLABLE_STATUSES.includes(doc.status) || doc.approvedAt) return `สถานะ ${doc.status} ยกเลิกไม่ได้ (อนุมัติแล้ว ส่ง SAP แล้ว หรือเป็นสถานะสุดท้าย)`;
      return undefined;
    }
    if (user?.role === 'SALES') {
      if (doc.status === 'CANCELLED') return 'เอกสารนี้ถูกยกเลิกแล้ว';
      if (doc.uploadedBy !== user.username) return 'ยกเลิกได้เฉพาะเอกสารที่คุณอัปโหลด';
      if (!SALES_CANCELLABLE_STATUSES.includes(doc.status)) return 'ยกเลิกได้เฉพาะเอกสารที่ยังรอคิว (QUEUED)';
      return undefined;
    }
    return 'ไม่มีสิทธิ์ยกเลิกเอกสาร';
  },

  /** ยกเลิกเอกสาร ต้องมีเหตุผล ไม่ลบเอกสารหรือไฟล์ */
  async cancel(id: string, reason: string): Promise<PoDocument> {
    if (!USE_MOCK) return unwrap(http.post(`/documents/${encodeURIComponent(id)}/cancel`, { reason }));
    await delay();
    const user = loadSession()?.user;
    const text = reason.trim();
    if (!text) throw new Error('กรุณาระบุเหตุผลที่ยกเลิก');
    if (text.length > 500) throw new Error('เหตุผลต้องไม่เกิน 500 ตัวอักษร');
    if (!user || (user.role !== 'SALES' && user.role !== 'ADMIN')) throw new Error('คุณไม่มีสิทธิ์ทำรายการนี้');
    const doc = mockStore.get().documents.find((d) => d.id === id);
    // Sales ขอเอกสารของคนอื่น = ไม่พบ เหมือน Backend (404)
    if (!doc || (user.role === 'SALES' && doc.uploadedBy !== user.username)) throw new Error('ไม่พบเอกสาร หรือคุณไม่มีสิทธิ์ดูเอกสารนี้');
    const blocked = documentService.cancelBlockedReason(doc, user);
    if (blocked) throw new Error(blocked);
    mockStore.update((db) => {
      const d = db.documents.find((x) => x.id === id)!;
      const from = d.status;
      Object.assign(d, { status: 'CANCELLED', cancelReason: text, cancelledBy: user.username, cancelledAt: new Date().toISOString() } satisfies Partial<PoDocument>);
      const jobs = cancelDocumentJobs(db, id, `ยกเลิกเอกสารโดย ${user.username}: ${text}`);
      pushAudit(db, {
        username: user.username,
        action: 'CANCEL',
        documentId: id,
        fieldName: 'Status',
        oldValue: from,
        newValue: 'CANCELLED',
        result: 'SUCCESS',
        remark: `เหตุผล: ${text}${jobs ? ` (ยกเลิกงานในคิว ${jobs} งาน)` : ''}`,
      });
    });
    return mockStore.get().documents.find((d) => d.id === id)!;
  },

  async retry(id: string): Promise<PoDocument> {
    if (!USE_MOCK) return unwrap(http.post(`/documents/${id}/retry`));
    await delay();
    const doc = mockStore.get().documents.find((d) => d.id === id);
    if (!doc) throw notFound('เอกสาร', id);
    if (!RETRYABLE.includes(doc.status)) throw new Error(`สถานะ ${doc.status} ไม่อนุญาตให้ Retry`);
    mockStore.update((db) => {
      // ใช้งานล่าสุดของเอกสาร เพื่อให้สถานะตรงกับ Processing Monitor (รวมงานส่ง SAP ที่ล้มเหลว)
      const job = db.processingJobs.find((j) => j.documentId === id);
      if (job?.status === 'FAILED') {
        retryJob(db, job.id, currentUsername());
        return;
      }
      const d = db.documents.find((x) => x.id === id)!;
      d.status = 'QUEUED';
      d.errorMessage = undefined;
      enqueueDocument(db, id);
      pushAudit(db, { username: currentUsername(), action: 'RETRY', documentId: id, result: 'SUCCESS' });
    });
    return mockStore.get().documents.find((d) => d.id === id)!;
  },
};
