import { describe, expect, it } from 'vitest';
import { escapeLike } from '../../src/repositories/document.repository.js';
import { byHashQuery, cancelBody, documentIdParams, documentListQuery, fileQuery } from '../../src/validators/document.validators.js';

describe('documentListQuery (DocumentQuery)', () => {
  it('ค่าเริ่มต้น: page 1, pageSize 1000, เรียง uploadedAt ล่าสุดก่อน', () => {
    expect(documentListQuery.parse({})).toEqual({ page: 1, pageSize: 1000, sortField: 'uploadedAt', sortOrder: 'desc' });
  });

  it('status รับได้ทั้ง array (status[]), ค่าเดียว และคั่นด้วย comma', () => {
    expect(documentListQuery.parse({ status: ['ERROR', 'RETRY_WAIT'] }).statuses).toEqual(['ERROR', 'RETRY_WAIT']);
    expect(documentListQuery.parse({ status: 'QUEUED' }).statuses).toEqual(['QUEUED']);
    expect(documentListQuery.parse({ status: 'NEW,QUEUED,NEW' }).statuses).toEqual(['NEW', 'QUEUED']);
    expect(documentListQuery.parse({ status: [] })).not.toHaveProperty('statuses');
  });

  it('สถานะที่ไม่มีจริงถูกปฏิเสธ', () => {
    expect(() => documentListQuery.parse({ status: ['QUEUED', "x' OR 1=1 --"] })).toThrow();
  });

  it('from/to ตามเวลา Asia/Bangkok แปลงเป็นช่วง UTC ทั้งวัน', () => {
    const q = documentListQuery.parse({ from: '2026-12-01', to: '2026-12-01' });
    expect(q.fromUtc?.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(q.toUtc?.toISOString()).toBe('2026-12-01T17:00:00.000Z');
  });

  it('วันที่ผิดรูปแบบ, ไม่มีอยู่จริง หรือ from หลัง to = error', () => {
    expect(() => documentListQuery.parse({ from: '01/12/2026' })).toThrow();
    expect(() => documentListQuery.parse({ from: '2026-02-30' })).toThrow();
    expect(() => documentListQuery.parse({ from: '2026-12-02', to: '2026-12-01' })).toThrow();
  });

  it('pageSize เกิน 5000 และ sortField นอก whitelist ถูกปฏิเสธ', () => {
    expect(() => documentListQuery.parse({ pageSize: '5001' })).toThrow();
    expect(() => documentListQuery.parse({ sortField: 'PasswordHash' })).toThrow();
    expect(documentListQuery.parse({ page: '2', pageSize: '50', sortField: 'fileName', sortOrder: 'asc' })).toMatchObject({
      page: 2,
      pageSize: 50,
      sortField: 'fileName',
      sortOrder: 'asc',
    });
  });

  it('search ตัดช่องว่าง ค่าว่างไม่ส่งต่อ และยาวเกิน 100 ถูกปฏิเสธ', () => {
    expect(documentListQuery.parse({ search: '  PO-1 ' }).search).toBe('PO-1');
    expect(documentListQuery.parse({ search: '   ' })).not.toHaveProperty('search');
    expect(() => documentListQuery.parse({ search: 'x'.repeat(101) })).toThrow();
  });
});

describe('validators อื่นของเอกสาร', () => {
  it('รหัสเอกสาร DOC-YYYY-NNNN เท่านั้น', () => {
    expect(documentIdParams.parse({ id: 'DOC-2026-0001' }).id).toBe('DOC-2026-0001');
    for (const id of ['DOC-26-1', 'doc-2026-0001', 'DOC-2026-0001;DROP', '1']) expect(() => documentIdParams.parse({ id })).toThrow();
  });

  it('sha256 hex 64 ตัว → Buffer 32 byte', () => {
    const hex = 'A'.repeat(64);
    expect(byHashQuery.parse({ sha256: hex }).sha256.length).toBe(32);
    expect(() => byHashQuery.parse({ sha256: 'zz' })).toThrow();
    expect(() => byHashQuery.parse({})).toThrow();
  });

  it('download=1 เป็น attachment ค่าอื่นเป็น inline', () => {
    expect(fileQuery.parse({ download: '1' }).download).toBe(true);
    expect(fileQuery.parse({}).download).toBe(false);
    expect(() => fileQuery.parse({ download: 'yes' })).toThrow();
  });

  it('escapeLike: % _ [ \\ ไม่เป็น wildcard', () => {
    expect(escapeLike('50%_[a]\\')).toBe('50\\%\\_\\[a]\\\\');
  });
});

describe('cancelBody (POST /documents/:id/cancel)', () => {
  it('ต้องมีเหตุผล: ไม่มี body, ไม่มี reason, ว่าง หรือมีแต่ช่องว่าง = error ข้อความไทย', () => {
    for (const body of [undefined, {}, { reason: '' }, { reason: '   ' }, { reason: 123 }]) {
      const r = cancelBody.safeParse(body);
      expect(r.success, JSON.stringify(body)).toBe(false);
      expect(r.error?.issues[0]?.message).toMatch(/เหตุผล/);
    }
  });

  it('ตัดช่องว่างหัวท้าย และยาวได้ไม่เกิน 500 ตัวอักษร', () => {
    expect(cancelBody.parse({ reason: '  อัปโหลดผิดไฟล์  ' })).toEqual({ reason: 'อัปโหลดผิดไฟล์' });
    expect(cancelBody.parse({ reason: 'ก'.repeat(500) }).reason).toHaveLength(500);
    expect(cancelBody.safeParse({ reason: 'ก'.repeat(501) }).success).toBe(false);
  });

  it('สถานะ CANCELLED ใช้เป็นตัวกรองรายการได้', () => {
    expect(documentListQuery.parse({ status: ['CANCELLED'] }).statuses).toEqual(['CANCELLED']);
  });
});
