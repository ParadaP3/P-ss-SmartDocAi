import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from 'pino';
import type { Db, Queryable } from '../config/db.js';
import type { DocumentStatus } from '../domain/documentStatus.js';
import { EXTRACTION_SCHEMA_VERSION, parseExtraction, type ParsedExtraction, type PoExtraction } from '../domain/extraction.js';
import { PermanentAiError, type AiExtractionOutput, type AiExtractionProvider } from '../integrations/ai/aiProvider.js';
import { extractText, type TextExtraction } from '../integrations/pdf/pdfText.js';
import { findDocumentById, transitionDocumentStatus } from '../repositories/document.repository.js';
import {
  claimNextJob,
  finishJob,
  insertExtraction,
  insertJobLog,
  latestValidExtraction,
  lockExpiredJobs,
  lockRunningJob,
  readJobDocument,
  renewLease,
  requeueJob,
  scheduleRetry,
  setJobType,
  setProcessingTime,
  updateDocumentFromExtraction,
  type ClaimedJob,
  type DocumentScope,
  type LogLevel,
} from '../repositories/processing.repository.js';
import type { SettingsService } from '../services/settings.service.js';
import { AppError } from '../utils/errors.js';

/**
 * Processing Worker (BE-5) รันแยก process ด้วย npm run worker
 * ขั้นตอนต่องาน: หยิบงาน (QUEUED/RETRY_WAIT → PROCESSING) → อ่านข้อความ PDF → AI (Mock) → ตรวจ schema
 *   ผ่าน: PROCESSING → EXTRACTED → NEED_MAPPING (ยังไม่มีระบบจับคู่จนถึง BE-7)
 *   ไม่ผ่าน: PROCESSING → NEED_REVIEW
 *   error ชั่วคราว: → RETRY_WAIT (exponential backoff) จนครบ retry.maxRetryCount แล้ว → ERROR
 *   error ถาวร: → ERROR ทันที
 * ทุกครั้งที่บันทึกผล: lock งาน + เอกสาร แล้วตรวจว่างานยัง RUNNING เป็นของ worker นี้ และเอกสารไม่ CANCELLED
 * ใน transaction เดียวกับการเขียนผล ถ้าไม่ผ่านจะทิ้งผลทั้งหมด (ไม่เขียนทับเอกสารที่ถูกยกเลิก)
 */

export interface WorkerOptions {
  workerId: string;
  leaseSeconds: number;
  jobTimeoutMs: number;
  pollIntervalMs: number;
  pdfMinTextChars: number;
  /** นาฬิกาของ worker (test ใช้เวลาอนาคตไกล ๆ เพื่อให้ worker จริงไม่เห็นงานของ test) */
  now?: () => Date;
  /** หยิบ/กู้เฉพาะเอกสารเหล่านี้ (ใช้ใน test) */
  scope?: DocumentScope;
  /** จำนวนงานที่หมดอายุที่กู้ต่อรอบ */
  recoverBatch?: number;
}

export type JobOutcome = 'NEED_MAPPING' | 'NEED_REVIEW' | 'RETRY_WAIT' | 'ERROR' | 'DISCARDED_CANCELLED' | 'LOST_LOCK' | 'SKIPPED';

export type RunResult = { kind: 'idle'; recovered: number } | { kind: 'processed'; recovered: number; jobNo: string; documentId: string; outcome: JobOutcome };

/** ระยะรอสูงสุดของ backoff (1 วัน) */
export const MAX_BACKOFF_SECONDS = 86_400;

/** exponential backoff: ครั้งที่ 1 รอ interval, ครั้งที่ 2 รอ 2 เท่า, ... ไม่เกิน MAX_BACKOFF_SECONDS */
export function backoffSeconds(intervalSec: number, attempt: number): number {
  return Math.min(MAX_BACKOFF_SECONDS, intervalSec * 2 ** Math.max(0, attempt - 1));
}

/** error ที่ไม่ต้อง retry (ไฟล์หาย, error ถาวรจาก AI) */
export class PermanentJobError extends Error {
  override name = 'PermanentJobError';
}

export class JobTimeoutError extends Error {
  override name = 'JobTimeoutError';
}

class LostLockError extends Error {
  override name = 'LostLockError';
}

const WORKER_STEPS: readonly DocumentStatus[] = ['PROCESSING', 'EXTRACTED', 'MAPPED'];

/** รอ promise แต่เลิกรอทันทีเมื่อ signal ถูก abort (งานที่หยุดเองไม่ได้ เช่น pdf-parse จะทำต่อเบื้องหลังแล้วถูกทิ้งผล) */
function raceAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

/** ข้อความที่แสดงผู้ใช้ได้ (error ที่ไม่รู้จักไม่ส่งรายละเอียดภายในออกไป รายละเอียดเต็มอยู่ใน log ของ worker) */
export function userMessage(err: unknown): string {
  if (err instanceof JobTimeoutError || err instanceof PermanentJobError || err instanceof AppError) return err.message;
  if (err instanceof Error && (err.name === 'TransientAiError' || err.name === 'PermanentAiError')) return `AI: ${err.message}`;
  const name = err instanceof Error ? err.name : 'Error';
  return `เกิดข้อผิดพลาดระหว่างประมวลผล (${name}) ระบบจะลองใหม่ตาม Retry Policy`;
}

const isPermanent = (err: unknown) => err instanceof PermanentAiError || err instanceof PermanentJobError;

type ExtractResult =
  | { kind: 'reused'; data: PoExtraction; provider: string }
  | { kind: 'new'; out: AiExtractionOutput; text: TextExtraction; parsed: ParsedExtraction; durationMs: number };

type Guard = { ok: true; documentStatus: DocumentStatus; startedAt: Date | null } | { ok: false; outcome: 'DISCARDED_CANCELLED' | 'LOST_LOCK' };

export class ProcessingWorker {
  private stopped = false;
  private wake: AbortController | undefined;
  private readonly now: () => Date;

  constructor(
    private readonly db: Db,
    private readonly settings: Pick<SettingsService, 'retryPolicy'>,
    private readonly provider: AiExtractionProvider,
    private readonly logger: Logger,
    private readonly opts: WorkerOptions,
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  /** วนทำงานจนกว่าจะเรียก stop() ไม่มีงาน = รอ pollIntervalMs (ไม่เรียก AI) */
  async start(): Promise<void> {
    this.logger.info({ workerId: this.opts.workerId, provider: this.provider.name }, 'Processing worker เริ่มทำงาน');
    while (!this.stopped) {
      let result: RunResult;
      try {
        result = await this.runOnce();
      } catch (err) {
        this.logger.error({ err }, 'worker ทำงานรอบนี้ไม่สำเร็จ จะลองใหม่รอบถัดไป');
        result = { kind: 'idle', recovered: 0 };
      }
      if (result.kind === 'processed') {
        this.logger.info({ jobNo: result.jobNo, outcome: result.outcome }, 'จบงาน');
        continue;
      }
      if (this.stopped) break;
      this.wake = new AbortController();
      await sleep(this.opts.pollIntervalMs, undefined, { signal: this.wake.signal }).catch(() => undefined);
    }
    this.logger.info('Processing worker หยุดแล้ว');
  }

  /** หยุดรับงานใหม่ งานที่ทำอยู่จะทำจนจบ */
  stop(): void {
    this.stopped = true;
    this.wake?.abort();
  }

  /** หนึ่งรอบ: กู้งานที่ lock หมดอายุ แล้วหยิบและทำหนึ่งงาน */
  async runOnce(): Promise<RunResult> {
    const recovered = await this.recoverExpired();
    const job = await this.claim();
    if (!job) return { kind: 'idle', recovered };
    if (job === 'SKIPPED') return { kind: 'processed', recovered, jobNo: '-', documentId: '-', outcome: 'SKIPPED' };
    const outcome = await this.process(job);
    return { kind: 'processed', recovered, jobNo: job.JobNo, documentId: job.DocumentId, outcome };
  }

  /* ------------------------------- หยิบงาน ------------------------------- */

  private async claim(): Promise<ClaimedJob | 'SKIPPED' | undefined> {
    try {
      return await this.db.transaction(async (q) => {
        const job = await claimNextJob(q, { workerId: this.opts.workerId, now: this.now(), leaseSeconds: this.opts.leaseSeconds, scope: this.opts.scope });
        if (!job) return undefined;
        const doc = await findDocumentById(q, job.DocumentId);
        // งาน QUEUED คู่กับเอกสาร QUEUED, งาน RETRY_WAIT คู่กับเอกสาร RETRY_WAIT (#2, #32)
        if (!doc || (doc.Status !== 'QUEUED' && doc.Status !== 'RETRY_WAIT')) {
          const msg = `สถานะเอกสาร ${doc?.Status ?? '(ไม่พบ)'} ไม่ตรงกับงานในคิว ปิดงานโดยไม่เปลี่ยนเอกสาร`;
          await finishJob(q, { jobId: job.JobId, status: 'FAILED', now: this.now(), errorMessage: msg });
          await insertJobLog(q, job.JobId, 'WARN', msg);
          return 'SKIPPED' as const;
        }
        await transitionDocumentStatus(q, job.DocumentId, doc.Status, 'PROCESSING', { clearError: true });
        await insertJobLog(q, job.JobId, 'INFO', `เริ่มงานครั้งที่ ${job.Attempts} (${job.JobType}) โดย ${this.opts.workerId}`);
        return job;
      });
    } catch (err) {
      // deadlock (1205) หรือ lock timeout: ปล่อยให้รอบถัดไปหยิบใหม่
      if ([1205, 1222].includes((err as { number?: number }).number ?? 0)) {
        this.logger.warn({ err }, 'หยิบงานชนกับ transaction อื่น จะลองใหม่');
        return undefined;
      }
      throw err;
    }
  }

  /* -------------------------------- ทำงาน -------------------------------- */

  private async process(job: ClaimedJob): Promise<JobOutcome> {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new JobTimeoutError(`ประมวลผลเกิน ${Math.round(this.opts.jobTimeoutMs / 1000)} วินาที`)), this.opts.jobTimeoutMs);
    const heartbeat = setInterval(() => {
      this.db
        .run((q) => renewLease(q, { jobId: job.JobId, workerId: this.opts.workerId, now: this.now(), leaseSeconds: this.opts.leaseSeconds }))
        .then((ok) => {
          if (!ok) ac.abort(new LostLockError('เสีย lock ของงาน (ถูกยกเลิกหรือถูกกู้คืน)'));
        })
        .catch((err: unknown) => this.logger.warn({ err, jobNo: job.JobNo }, 'ต่ออายุ lock ไม่สำเร็จ'));
    }, Math.max(1000, (this.opts.leaseSeconds * 1000) / 3));
    timer.unref();
    heartbeat.unref();
    try {
      const result = await this.extract(job, ac.signal);
      ac.signal.throwIfAborted();
      const outcome = await this.commitExtraction(job, result);
      if (outcome !== 'EXTRACTED') return outcome;
      return await this.commitMapping(job);
    } catch (err) {
      return await this.commitFailure(job, err);
    } finally {
      clearTimeout(timer);
      clearInterval(heartbeat);
    }
  }

  private async extract(job: ClaimedJob, signal: AbortSignal): Promise<ExtractResult> {
    // ผลที่ผ่าน schema แล้ว (เช่น กู้งานหลัง worker ตาย หรือ Retry จาก NEED_MAPPING) ใช้ซ้ำ ไม่เรียก AI อีก (#13, #15)
    const reuse = await this.db.run((q) => latestValidExtraction(q, job.DocumentId, EXTRACTION_SCHEMA_VERSION));
    if (reuse) {
      await this.log(job, 'INFO', `ใช้ผลอ่านเดิม (${reuse.Provider} #${reuse.ExtractionId}) ไม่เรียก AI ซ้ำ`);
      return { kind: 'reused', data: JSON.parse(reuse.ParsedJson) as PoExtraction, provider: reuse.Provider };
    }
    const doc = await this.db.run((q) => readJobDocument(q, job.DocumentId));
    if (!doc) throw new PermanentJobError('ไม่พบไฟล์ของเอกสาร');
    if (job.JobType !== 'AI_EXTRACTION') await this.db.run((q) => setJobType(q, job.JobId, 'AI_EXTRACTION'));

    const t0 = performance.now();
    const text = await raceAbort(extractText(doc.FileType, doc.Content, this.opts.pdfMinTextChars), signal);
    if (text.warning) await this.log(job, 'WARN', text.warning);
    const chars = text.text ? text.text.length : 0;
    await this.log(job, 'INFO', `ชนิดเอกสาร ${text.sourceKind}${text.pages ? ` ${text.pages} หน้า` : ''} ข้อความ ${chars} ตัวอักษร`);

    const out = await raceAbort(
      this.provider.extract({
        documentNo: doc.DocumentNo, fileName: doc.FileName, fileType: doc.FileType, mimeType: doc.MimeType,
        content: doc.Content, sourceKind: text.sourceKind, text: text.text, signal,
      }),
      signal,
    );
    return { kind: 'new', out, text, parsed: parseExtraction(out.rawResponse), durationMs: Math.round(performance.now() - t0) };
  }

  /**
   * lock งานและเอกสาร แล้วตรวจก่อนเขียนผล (เรียกใน transaction เดียวกับการเขียน)
   * เอกสาร CANCELLED = ทิ้งผล (บันทึกเฉพาะ JobLog), งานไม่ใช่ของเราแล้ว = ไม่เขียนอะไรเลย
   */
  private async guard(q: Queryable, job: ClaimedJob): Promise<Guard> {
    const st = await lockRunningJob(q, job.JobId);
    if (st?.DocumentStatus === 'CANCELLED') {
      await insertJobLog(q, job.JobId, 'INFO', 'เอกสารถูกยกเลิกระหว่างประมวลผล ทิ้งผลการประมวลผล ไม่เปลี่ยนสถานะเอกสาร');
      return { ok: false, outcome: 'DISCARDED_CANCELLED' };
    }
    if (!st || st.JobStatus !== 'RUNNING' || st.LockedBy !== this.opts.workerId) return { ok: false, outcome: 'LOST_LOCK' };
    return { ok: true, documentStatus: st.DocumentStatus, startedAt: st.StartedAt };
  }

  private elapsedSec(startedAt: Date | null): number {
    return startedAt ? Math.max(0, Math.round((this.now().getTime() - startedAt.getTime()) / 1000)) : 0;
  }

  private async commitExtraction(job: ClaimedJob, r: ExtractResult): Promise<JobOutcome | 'EXTRACTED'> {
    return this.db.transaction(async (q) => {
      const g = await this.guard(q, job);
      if (!g.ok) return g.outcome;

      let data: PoExtraction | undefined;
      if (r.kind === 'reused') {
        data = r.data;
      } else {
        await insertExtraction(q, {
          documentId: job.DocumentId,
          provider: r.out.provider,
          model: r.out.model,
          promptVersion: r.out.promptVersion,
          schemaVersion: EXTRACTION_SCHEMA_VERSION,
          sourceKind: r.text.sourceKind,
          extractedText: r.text.text,
          rawResponse: r.out.rawResponse,
          parsedJson: r.parsed.valid ? JSON.stringify(r.parsed.data) : null,
          schemaValid: r.parsed.valid,
          confidence: r.parsed.valid ? r.parsed.data.confidence : null,
          ...(r.out.inputTokens !== undefined ? { inputTokens: r.out.inputTokens } : {}),
          ...(r.out.outputTokens !== undefined ? { outputTokens: r.out.outputTokens } : {}),
          ...(r.out.estimatedCostUsd !== undefined ? { estimatedCostUsd: r.out.estimatedCostUsd } : {}),
          durationMs: r.durationMs,
          errorMessage: r.parsed.valid ? null : r.parsed.error,
        });
        if (r.parsed.valid) data = r.parsed.data;
      }
      const seconds = this.elapsedSec(g.startedAt);

      if (!data) {
        // #4 ผลไม่ผ่าน schema: ให้คนตรวจและกรอกเอง
        const msg = `ผลอ่านเอกสารไม่ผ่านการตรวจรูปแบบ ต้องตรวจและกรอกข้อมูลเอง (${r.kind === 'new' && !r.parsed.valid ? r.parsed.error : ''})`;
        await transitionDocumentStatus(q, job.DocumentId, 'PROCESSING', 'NEED_REVIEW', { errorMessage: msg });
        await setProcessingTime(q, job.DocumentId, seconds);
        await finishJob(q, { jobId: job.JobId, status: 'COMPLETED', now: this.now() });
        await insertJobLog(q, job.JobId, 'WARN', msg);
        return 'NEED_REVIEW';
      }

      // #3 ได้ผลและบันทึก DocumentExtractions แล้ว
      await transitionDocumentStatus(q, job.DocumentId, 'PROCESSING', 'EXTRACTED', { clearError: true });
      await updateDocumentFromExtraction(q, {
        documentId: job.DocumentId,
        customerName: data.header.customerName,
        taxId: data.header.customerTaxId,
        customerPo: data.header.customerPo,
        total: data.summary.grandTotal,
        confidence: data.confidence,
        processingTimeSec: seconds,
      });
      await setJobType(q, job.JobId, 'MASTER_DATA_MAPPING');
      const provider = r.kind === 'new' ? r.out.provider : r.provider;
      await insertJobLog(q, job.JobId, 'INFO', `อ่านเอกสารสำเร็จ (${provider}) ${data.lines.length} บรรทัด ความมั่นใจ ${data.confidence}%`);
      return 'EXTRACTED';
    });
  }

  /** ขั้นจับคู่ลูกค้า/สินค้า: ยังไม่มีจนถึง BE-7 จึงเป็น NEED_MAPPING (#6) เสมอ */
  private async commitMapping(job: ClaimedJob): Promise<JobOutcome> {
    return this.db.transaction(async (q) => {
      const g = await this.guard(q, job);
      if (!g.ok) return g.outcome;
      await transitionDocumentStatus(q, job.DocumentId, 'EXTRACTED', 'NEED_MAPPING');
      await setProcessingTime(q, job.DocumentId, this.elapsedSec(g.startedAt));
      await finishJob(q, { jobId: job.JobId, status: 'COMPLETED', now: this.now() });
      await insertJobLog(q, job.JobId, 'INFO', 'ยังไม่มีระบบจับคู่ลูกค้าและสินค้าอัตโนมัติ (BE-7) เอกสารรอผู้ใช้จับคู่ (NEED_MAPPING)');
      return 'NEED_MAPPING';
    });
  }

  private async commitFailure(job: ClaimedJob, err: unknown): Promise<JobOutcome> {
    if (err instanceof LostLockError) {
      // ไม่ใช่งานของเราแล้ว: ถ้าเพราะถูกยกเลิก guard จะบันทึก log ให้ ถ้าถูกกู้คืนไปไม่เขียนอะไร
      return this.db.transaction(async (q) => {
        const g = await this.guard(q, job);
        return g.ok ? 'LOST_LOCK' : g.outcome;
      });
    }
    this.logger.warn({ err, jobNo: job.JobNo }, 'งานล้มเหลว');
    const msg = userMessage(err);
    const policy = await this.settings.retryPolicy();
    return this.db.transaction(async (q) => {
      const g = await this.guard(q, job);
      if (!g.ok) return g.outcome;
      const from = g.documentStatus;
      const retryable = !isPermanent(err) && job.Attempts < policy.maxRetryCount && WORKER_STEPS.includes(from);
      if (retryable) {
        const wait = backoffSeconds(policy.retryIntervalSec, job.Attempts);
        const next = new Date(this.now().getTime() + wait * 1000);
        const text = `${msg} (ครั้งที่ ${job.Attempts}/${policy.maxRetryCount} จะลองใหม่ในอีก ${wait} วินาที)`;
        await scheduleRetry(q, { jobId: job.JobId, nextRunAt: next, errorMessage: text });
        await transitionDocumentStatus(q, job.DocumentId, from, 'RETRY_WAIT', { errorMessage: text });
        await insertJobLog(q, job.JobId, 'WARN', text);
        return 'RETRY_WAIT';
      }
      const text = isPermanent(err) ? msg : `${msg} (ครบ ${job.Attempts}/${policy.maxRetryCount} ครั้งแล้ว)`;
      await finishJob(q, { jobId: job.JobId, status: 'FAILED', now: this.now(), errorMessage: text });
      if (WORKER_STEPS.includes(from)) await transitionDocumentStatus(q, job.DocumentId, from, 'ERROR', { errorMessage: text });
      await insertJobLog(q, job.JobId, 'ERROR', text);
      return 'ERROR';
    });
  }

  /* ------------------------------ กู้งานค้าง ------------------------------ */

  /**
   * งาน RUNNING ที่ lock หมดอายุ (worker ตาย): ยังไม่ครบจำนวน = กลับเข้าคิว (#13), ครบแล้ว = FAILED + เอกสาร ERROR (#12)
   * Attempts นับตอนหยิบงานแล้ว worker ที่ตายซ้ำ ๆ จึงจบที่ ERROR เสมอ ไม่วนไม่จบ
   */
  async recoverExpired(): Promise<number> {
    const policy = await this.settings.retryPolicy();
    return this.db.transaction(async (q) => {
      const rows = await lockExpiredJobs(q, { now: this.now(), limit: this.opts.recoverBatch ?? 20, scope: this.opts.scope });
      for (const r of rows) {
        const who = r.LockedBy ?? 'worker';
        if (!WORKER_STEPS.includes(r.DocumentStatus)) {
          const msg = `lock หมดอายุแต่เอกสารอยู่สถานะ ${r.DocumentStatus} ปิดงานโดยไม่เปลี่ยนเอกสาร`;
          await finishJob(q, { jobId: r.JobId, status: 'FAILED', now: this.now(), errorMessage: msg });
          await insertJobLog(q, r.JobId, 'WARN', msg);
        } else if (r.Attempts >= policy.maxRetryCount) {
          const msg = `${who} หยุดทำงานระหว่างประมวลผลครบ ${r.Attempts}/${policy.maxRetryCount} ครั้ง หยุด retry อัตโนมัติ`;
          await finishJob(q, { jobId: r.JobId, status: 'FAILED', now: this.now(), errorMessage: msg });
          await transitionDocumentStatus(q, r.DocumentId, r.DocumentStatus, 'ERROR', { errorMessage: msg });
          await insertJobLog(q, r.JobId, 'ERROR', msg);
        } else {
          const msg = `${who} หยุดทำงานระหว่างประมวลผล (lock หมดอายุ) กลับเข้าคิว ครั้งที่ ${r.Attempts}/${policy.maxRetryCount}`;
          await requeueJob(q, { jobId: r.JobId, now: this.now(), errorMessage: msg });
          await transitionDocumentStatus(q, r.DocumentId, r.DocumentStatus, 'QUEUED', { clearError: true });
          await insertJobLog(q, r.JobId, 'WARN', msg);
        }
      }
      return rows.length;
    });
  }

  private log(job: ClaimedJob, level: LogLevel, message: string): Promise<void> {
    return this.db.run((q) => insertJobLog(q, job.JobId, level, message));
  }
}
