import type { RequestHandler } from 'express';
import { requestMeta, requireAuth } from '../middlewares/auth.js';
import type { ProcessingService } from '../services/processing.service.js';
import { ok } from '../utils/response.js';
import { jobIdParams, jobListQuery } from '../validators/processing.validators.js';

export function processingController(processing: ProcessingService) {
  const list: RequestHandler = async (req, res) => {
    ok(res, await processing.listJobs(requireAuth(req), jobListQuery.parse(req.query)));
  };

  const retry: RequestHandler = async (req, res) => {
    const { id } = jobIdParams.parse(req.params);
    await processing.retry(requireAuth(req), id, requestMeta(req));
    ok(res, null, 'สั่ง Retry แล้ว');
  };

  return { list, retry };
}
