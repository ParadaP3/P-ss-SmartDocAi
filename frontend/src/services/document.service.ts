import dayjs from 'dayjs';
import type { DocumentQuery, Paginated, PoDocument, UploadDocumentRequest } from '@/types';
import { mockStore } from '@/mocks/store';
import { enqueueDocument, pushAudit, retryBlockedReason, retryJob } from '@/mocks/workflow';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, currentUsername, delay, notFound, paginate } from './mock-utils';

const RETRYABLE = ['ERROR', 'RETRY_WAIT', 'NEED_MAPPING'];

/** Object URL ของไฟล์ที่อัปโหลดในเซสชันนี้ (เก็บในหน่วยความจำเท่านั้น ไม่ลง LocalStorage) */
const localFileUrls = new Map<string, string>();

export const documentService = {
  async list(q: DocumentQuery = {}): Promise<Paginated<PoDocument>> {
    if (!USE_MOCK) return unwrap(http.get('/documents', { params: q }));
    await delay();
    let rows = [...mockStore.get().documents];
    if (q.status?.length) rows = rows.filter((d) => q.status!.includes(d.status));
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

  async findBySha256(sha256: string): Promise<PoDocument | undefined> {
    if (!USE_MOCK) return unwrap(http.get('/documents/by-hash', { params: { sha256 } }));
    return mockStore.get().documents.find((d) => d.sha256 === sha256);
  },

  /** Mock Upload: สร้างรายการเอกสารสถานะ QUEUED (ไม่เก็บไฟล์จริงใน LocalStorage) */
  async upload(req: UploadDocumentRequest, file?: File): Promise<PoDocument> {
    if (!USE_MOCK) {
      if (!file) return unwrap(http.post('/documents', req));
      const form = new FormData();
      form.append('file', file);
      form.append('sha256', req.sha256);
      return unwrap(http.post('/documents', form));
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

  /** URL สำหรับแสดงไฟล์: ไฟล์ที่อัปโหลดในเซสชันนี้ หรือไฟล์ตัวอย่างของ Mock */
  fileUrl: (doc: PoDocument): string | undefined => localFileUrls.get(doc.id) ?? doc.sampleFileUrl,

  /** เหตุผลที่ Retry ไม่ได้ (ไม่มีค่า = Retry ได้) */
  retryBlockedReason(doc: PoDocument): string | undefined {
    if (!RETRYABLE.includes(doc.status)) return `Retry ได้เฉพาะสถานะ ${RETRYABLE.join(', ')}`;
    if (!USE_MOCK) return undefined;
    const db = mockStore.get();
    const job = db.processingJobs.find((j) => j.documentId === doc.id);
    return job?.status === 'FAILED' ? retryBlockedReason(db, job) : undefined;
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
