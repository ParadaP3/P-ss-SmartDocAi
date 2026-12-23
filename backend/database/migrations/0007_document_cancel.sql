-- 0007: ยกเลิกเอกสาร (BE-4.1, STATE_MACHINE.md ข้อ 3 #37)
-- ยกเลิก = เปลี่ยนสถานะเป็น CANCELLED ไม่ลบแถว Documents หรือ DocumentFiles
-- ไฟล์ของเอกสารที่ยกเลิกแล้วอัปโหลดซ้ำได้ จึงต้องตัด CANCELLED ออกจาก unique index ของ SHA256

-- 1) สถานะเอกสาร: เพิ่ม CANCELLED (19 ค่า)
ALTER TABLE dbo.Documents DROP CONSTRAINT CK_Documents_Status;
ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT CK_Documents_Status CHECK ([Status] IN (
    'NEW', 'QUEUED', 'PROCESSING', 'EXTRACTED', 'NEED_MAPPING', 'MAPPED', 'VALIDATED',
    'PENDING_REVIEW', 'NEED_REVIEW', 'PENDING_APPROVAL', 'APPROVED', 'POSTING', 'POSTING_UNKNOWN',
    'COMPLETED', 'DUPLICATE', 'REJECTED', 'RETRY_WAIT', 'ERROR', 'CANCELLED'));

-- 2) ใคร เมื่อไร เพราะอะไร (ประวัติเต็มอยู่ใน AuditLogs action CANCEL)
ALTER TABLE dbo.Documents ADD
    CancelReason  nvarchar(500) NULL,
    CancelledBy   varchar(50)   NULL,
    CancelledAt   datetime2(3)  NULL;
GO

ALTER TABLE dbo.Documents WITH CHECK ADD CONSTRAINT CK_Documents_Cancel CHECK (
    ([Status] = 'CANCELLED' AND CancelReason IS NOT NULL AND CancelledBy IS NOT NULL AND CancelledAt IS NOT NULL)
    OR ([Status] <> 'CANCELLED' AND CancelReason IS NULL AND CancelledBy IS NULL AND CancelledAt IS NULL));

-- 3) ไฟล์ซ้ำ: เอกสาร REJECTED และ CANCELLED ไม่นับ (PROJECT_CONTEXT ข้อ 11 ระดับ 1)
--    filtered index ใช้ NOT IN ไม่ได้ จึงเขียนเป็น <> สองเงื่อนไข
DROP INDEX UQ_Documents_Sha256 ON dbo.Documents;
CREATE UNIQUE INDEX UQ_Documents_Sha256 ON dbo.Documents (Sha256)
    WHERE [Status] <> 'REJECTED' AND [Status] <> 'CANCELLED';

-- 4) งานในคิวของเอกสารที่ยกเลิก: CANCELLED (worker หยิบเฉพาะ QUEUED และ RETRY_WAIT)
--    UQ_ProcessingQueue_ActivePerDocument ไม่นับ CANCELLED อยู่แล้ว
ALTER TABLE dbo.ProcessingQueue DROP CONSTRAINT CK_ProcessingQueue_Status;
ALTER TABLE dbo.ProcessingQueue WITH CHECK ADD CONSTRAINT CK_ProcessingQueue_Status
    CHECK ([Status] IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRY_WAIT', 'CANCELLED'));

-- 5) Audit action ใหม่ CANCEL
ALTER TABLE dbo.AuditLogs DROP CONSTRAINT CK_AuditLogs_Action;
ALTER TABLE dbo.AuditLogs WITH CHECK ADD CONSTRAINT CK_AuditLogs_Action CHECK ([Action] IN (
    'LOGIN', 'LOGOUT', 'UPLOAD', 'AI_EXTRACT', 'MAPPING', 'EDIT', 'VALIDATE', 'SUBMIT',
    'APPROVE', 'REJECT', 'RETURN', 'AUTO_APPROVED', 'POST_SAP', 'VERIFY_SAP', 'RETRY',
    'USER', 'SETTINGS', 'DOWNLOAD', 'CANCEL'));
