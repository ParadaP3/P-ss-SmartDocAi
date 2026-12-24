import type { PostingOutcome, ProcessingJob, ProcessingJobRow } from '@/types';
import { mockStore } from '@/mocks/store';
import { resolveUnknown, retryBlockedReason, retryJob } from '@/mocks/workflow';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { assertAccess, currentUsername, delay } from './mock-utils';

export const processingService = {
  async listJobs(): Promise<ProcessingJobRow[]> {
    if (!USE_MOCK) return unwrap(http.get('/processing/jobs'));
    // หน้า Processing Monitor เฉพาะ Admin (ตรงกับ Backend processing.view)
    assertAccess('processing');
    await delay(100);
    const db = mockStore.get();
    return db.processingJobs.map((j) => ({
      ...j,
      // ใช้ค่าปัจจุบันจาก Settings ให้ตรงกับเกณฑ์ที่ใช้บล็อก Retry
      maxRetry: db.settings.retry.maxRetryCount,
      documentStatus: db.documents.find((d) => d.id === j.documentId)?.status,
      retryBlockedReason: retryBlockedReason(db, j),
    }));
  },

  async listPostingJobs(documentId: string): Promise<ProcessingJob[]> {
    if (!USE_MOCK) return unwrap(http.get('/processing/jobs', { params: { documentId, jobType: 'SAP_POSTING' } }));
    await delay(100);
    return mockStore.get().processingJobs.filter((j) => j.documentId === documentId && j.jobType === 'SAP_POSTING');
  },

  /** POSTING_UNKNOWN ห้าม Retry โดยตรงจนกว่าจะตรวจสอบผลใน SAP */
  async retry(jobId: string): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/processing/jobs/${jobId}/retry`));
    assertAccess('processing');
    await delay();
    mockStore.update((db) => retryJob(db, jobId, currentUsername()));
  },

  /** บันทึกผลตรวจสอบใน SAP ของงาน POSTING_UNKNOWN */
  async verifyPosting(jobId: string, foundInSap: boolean): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/processing/jobs/${jobId}/verify`, { foundInSap }));
    assertAccess('processing');
    await delay();
    mockStore.update((db) => resolveUnknown(db, jobId, foundInSap, currentUsername()));
  },

  /** (Mock เท่านั้น) ผลที่ตัวจำลองจะให้กับงานส่ง SAP ถัดไป */
  async getPostingOutcome(): Promise<PostingOutcome> {
    return mockStore.get().simulation.postingOutcome;
  },

  setPostingOutcome(outcome: PostingOutcome) {
    mockStore.update((db) => {
      db.simulation.postingOutcome = outcome;
    });
  },
};
