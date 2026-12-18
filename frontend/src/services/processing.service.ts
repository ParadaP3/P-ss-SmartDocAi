import type { JobType, ProcessingJob } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { addAudit, delay, notFound } from './mock-utils';

export const processingService = {
  async listJobs(jobType?: JobType): Promise<ProcessingJob[]> {
    if (!USE_MOCK) return unwrap(http.get('/processing/jobs', { params: { jobType } }));
    await delay();
    return mockStore.get().processingJobs.filter((j) => !jobType || j.jobType === jobType);
  },

  async listFailed(): Promise<ProcessingJob[]> {
    if (!USE_MOCK) return unwrap(http.get('/processing/jobs/failed'));
    await delay();
    return mockStore.get().processingJobs.filter((j) => j.status === 'FAILED' || j.status === 'POSTING_UNKNOWN');
  },

  /** POSTING_UNKNOWN ห้าม Retry โดยตรงจนกว่าจะตรวจสอบผลใน SAP */
  async retry(jobId: string): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post(`/processing/jobs/${jobId}/retry`));
    await delay();
    const job = mockStore.get().processingJobs.find((j) => j.id === jobId);
    if (!job) throw notFound('Job', jobId);
    if (job.status === 'POSTING_UNKNOWN') throw new Error('สถานะ POSTING_UNKNOWN ต้องตรวจสอบผลใน SAP ก่อน ห้าม Retry โดยตรง');
    if (job.status !== 'FAILED') throw new Error('Retry ได้เฉพาะ Job ที่ล้มเหลว');
    mockStore.update((db) => {
      const j = db.processingJobs.find((x) => x.id === jobId);
      if (j) {
        j.status = 'QUEUED';
        j.retryCount += 1;
        j.errorMessage = undefined;
        j.logs.push({ at: new Date().toISOString(), level: 'INFO', message: 'สั่ง Retry โดยผู้ใช้' });
      }
    });
    addAudit({ action: 'RETRY', documentId: job.documentId, result: 'SUCCESS', remark: jobId });
  },
};
