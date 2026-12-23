import type { RequestHandler, Response } from 'express';
import { requestMeta, requireAuth } from '../middlewares/auth.js';
import type { DocumentService } from '../services/document.service.js';
import { created, ok } from '../utils/response.js';
import { byHashQuery, cancelBody, documentIdParams, documentListQuery, fileQuery } from '../validators/document.validators.js';

/** อ่านไฟล์จาก DB ครั้งละ 1 MB */
export const FILE_CHUNK_BYTES = 1024 * 1024;

/**
 * Content-Disposition ที่ปลอดภัยกับชื่อไฟล์ภาษาไทย (RFC 6266 / 5987)
 * filename = ชื่อ ASCII สำรอง, filename* = ชื่อจริงแบบ UTF-8
 */
export function contentDisposition(type: 'inline' | 'attachment', fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'document';
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** รอให้ buffer ของ response ว่าง หรือ client ปิดการเชื่อมต่อ */
function drained(res: Response): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.once('drain', done);
    res.once('close', done);
  });
}

export function documentController(docs: DocumentService) {
  const list: RequestHandler = async (req, res) => {
    ok(res, await docs.list(requireAuth(req), documentListQuery.parse(req.query)));
  };

  const byHash: RequestHandler = async (req, res) => {
    const { sha256 } = byHashQuery.parse(req.query);
    ok(res, await docs.findByHash(requireAuth(req), sha256));
  };

  const get: RequestHandler = async (req, res) => {
    const { id } = documentIdParams.parse(req.params);
    ok(res, await docs.get(requireAuth(req), id));
  };

  const upload: RequestHandler = async (req, res) => {
    const { document, warning } = await docs.upload(requireAuth(req), req.file, requestMeta(req));
    created(res, document, warning);
  };

  const retry: RequestHandler = async (req, res) => {
    const { id } = documentIdParams.parse(req.params);
    ok(res, await docs.retry(requireAuth(req), id, requestMeta(req)));
  };

  const cancel: RequestHandler = async (req, res) => {
    const { id } = documentIdParams.parse(req.params);
    const { reason } = cancelBody.parse(req.body ?? {});
    ok(res, await docs.cancel(requireAuth(req), id, reason, requestMeta(req)), 'ยกเลิกเอกสารแล้ว');
  };

  /** ส่งไฟล์ต้นฉบับเป็น stream ทีละช่วง (ตรวจสิทธิ์และบันทึก Audit ใน openFile ก่อนส่ง header) */
  const file: RequestHandler = async (req, res) => {
    const { id } = documentIdParams.parse(req.params);
    const { download } = fileQuery.parse(req.query);
    const f = await docs.openFile(requireAuth(req), id, download, requestMeta(req));

    res.status(200);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Length', String(f.length));
    res.setHeader('Content-Disposition', contentDisposition(download ? 'attachment' : 'inline', f.fileName));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    try {
      for (let offset = 0; offset < f.length; offset += FILE_CHUNK_BYTES) {
        if (res.destroyed) return; // client ปิดไปแล้ว
        const chunk = await f.read(offset, Math.min(FILE_CHUNK_BYTES, f.length - offset));
        if (!res.write(chunk)) await drained(res);
      }
      res.end();
    } catch (err) {
      // ส่ง header ไปแล้ว ตอบ JSON ไม่ได้ ตัดการเชื่อมต่อให้ client รู้ว่าไฟล์ไม่ครบ (Content-Length ไม่ตรง)
      req.log.error({ err, documentId: id }, 'ส่งไฟล์ไม่สำเร็จกลางทาง');
      res.destroy();
    }
  };

  return { list, byHash, get, upload, retry, cancel, file };
}
