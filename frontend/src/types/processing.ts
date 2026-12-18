export type JobType = 'DOCUMENT_QUEUE' | 'AI_EXTRACTION' | 'MASTER_DATA_MAPPING' | 'VALIDATION' | 'SAP_POSTING';

export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'RETRY_WAIT' | 'POSTING_UNKNOWN';

export interface ProcessingLog {
  at: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface ProcessingJob {
  id: string;
  documentId: string;
  jobType: JobType;
  status: JobStatus;
  retryCount: number;
  maxRetry: number;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
  logs: ProcessingLog[];
}
