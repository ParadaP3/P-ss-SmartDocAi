-- 0006: เอกสาร, ไฟล์ต้นฉบับ และคิวประมวลผล (DB_SCHEMA.md ข้อ 4 และ 7) สำหรับ BE-4
-- ไฟล์เก็บใน DocumentFiles (varbinary(max)) แยกจาก metadata ไม่เขียนลง disk
-- ยังไม่แยก filegroup FG_FILES ตามที่ DB_SCHEMA แนะนำ เพราะต้องเพิ่มไฟล์ข้อมูลบน disk ของ Server (ทำใน BE-11 ร่วมกับผู้ดูแล)

CREATE TABLE dbo.Documents (
    DocumentId                 bigint IDENTITY(1,1) NOT NULL,
    DocumentNo                 varchar(20)    NOT NULL,
    FileName                   nvarchar(260)  NOT NULL,
    FileType                   varchar(4)     NOT NULL,
    MimeType                   varchar(50)    NOT NULL,
    FileSize                   int            NOT NULL,
    Sha256                     binary(32)     NOT NULL,
    [Status]                   varchar(20)    NOT NULL,
    CustomerNameFromDocument   nvarchar(200)  NULL,
    CustomerTaxIdFromDocument  varchar(20)    NULL,
    CardCode                   nvarchar(15)   NULL,
    CustomerPo                 nvarchar(100)  NULL,
    DocumentTotal              decimal(19,4)  NULL,
    AiConfidence               decimal(5,2)   NULL,
    ProcessingTimeSec          int            NULL,
    SubmittedBy                varchar(50)    NULL,
    SubmittedAt                datetime2(3)   NULL,
    ApprovedBy                 nvarchar(100)  NULL,
    ApprovedAt                 datetime2(3)   NULL,
    RejectReason               nvarchar(500)  NULL,
    ReturnReason               nvarchar(500)  NULL,
    ErrorMessage               nvarchar(1000) NULL,
    UploadedByUserId           bigint         NOT NULL,
    UploadedAt                 datetime2(3)   NOT NULL CONSTRAINT DF_Documents_UploadedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt                  datetime2(3)   NOT NULL CONSTRAINT DF_Documents_UpdatedAt DEFAULT (SYSUTCDATETIME()),
    RowVer                     rowversion     NOT NULL,
    CONSTRAINT PK_Documents PRIMARY KEY (DocumentId),
    CONSTRAINT UQ_Documents_DocumentNo UNIQUE (DocumentNo),
    CONSTRAINT FK_Documents_UploadedBy FOREIGN KEY (UploadedByUserId) REFERENCES dbo.Users (UserId),
    CONSTRAINT CK_Documents_FileType CHECK (FileType IN ('PDF', 'JPG', 'JPEG', 'PNG')),
    CONSTRAINT CK_Documents_FileSize CHECK (FileSize > 0 AND FileSize <= 20971520),
    CONSTRAINT CK_Documents_AiConfidence CHECK (AiConfidence IS NULL OR (AiConfidence >= 0 AND AiConfidence <= 100)),
    -- ค่าตาม DocumentStatus ใน frontend/src/types/document.ts (18 ค่า)
    CONSTRAINT CK_Documents_Status CHECK ([Status] IN (
        'NEW', 'QUEUED', 'PROCESSING', 'EXTRACTED', 'NEED_MAPPING', 'MAPPED', 'VALIDATED',
        'PENDING_REVIEW', 'NEED_REVIEW', 'PENDING_APPROVAL', 'APPROVED', 'POSTING', 'POSTING_UNKNOWN',
        'COMPLETED', 'DUPLICATE', 'REJECTED', 'RETRY_WAIT', 'ERROR'))
);

-- ไฟล์ซ้ำ (SHA256) ห้ามมีได้มากกว่า 1 เอกสารที่ยังมีผล ยกเว้นเอกสารที่ถูก Reject (PROJECT_CONTEXT ข้อ 11 ระดับ 1)
-- เป็นตัวกันสุดท้ายเมื่ออัปโหลดไฟล์เดียวกันพร้อมกันสองคน
CREATE UNIQUE INDEX UQ_Documents_Sha256 ON dbo.Documents (Sha256) WHERE [Status] <> 'REJECTED';
-- หาไฟล์ซ้ำรวมเอกสาร REJECTED (GET /documents/by-hash)
CREATE INDEX IX_Documents_Sha256 ON dbo.Documents (Sha256) INCLUDE ([Status], UploadedAt);
CREATE INDEX IX_Documents_Status_UploadedAt ON dbo.Documents ([Status], UploadedAt DESC);
CREATE INDEX IX_Documents_UploadedAt ON dbo.Documents (UploadedAt DESC);
-- Sales เห็นเฉพาะเอกสารของตัวเอง
CREATE INDEX IX_Documents_UploadedBy ON dbo.Documents (UploadedByUserId, UploadedAt DESC);
CREATE INDEX IX_Documents_CardCode_CustomerPo ON dbo.Documents (CardCode, CustomerPo);

CREATE TABLE dbo.DocumentFiles (
    DocumentId  bigint          NOT NULL,
    Content     varbinary(max)  NOT NULL,
    CreatedAt   datetime2(3)    NOT NULL CONSTRAINT DF_DocumentFiles_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_DocumentFiles PRIMARY KEY (DocumentId),
    CONSTRAINT FK_DocumentFiles_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents (DocumentId),
    CONSTRAINT CK_DocumentFiles_Content CHECK (DATALENGTH(Content) > 0)
);

CREATE TABLE dbo.ProcessingQueue (
    JobId         bigint IDENTITY(1,1) NOT NULL,
    JobNo         varchar(20)    NOT NULL,
    DocumentId    bigint         NOT NULL,
    JobType       varchar(25)    NOT NULL,
    [Status]      varchar(15)    NOT NULL,
    Attempts      int            NOT NULL CONSTRAINT DF_ProcessingQueue_Attempts DEFAULT (0),
    NextRunAt     datetime2(3)   NOT NULL CONSTRAINT DF_ProcessingQueue_NextRunAt DEFAULT (SYSUTCDATETIME()),
    LockedBy      varchar(100)   NULL,
    LockedUntil   datetime2(3)   NULL,
    StartedAt     datetime2(3)   NULL,
    CompletedAt   datetime2(3)   NULL,
    ErrorMessage  nvarchar(1000) NULL,
    CreatedAt     datetime2(3)   NOT NULL CONSTRAINT DF_ProcessingQueue_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_ProcessingQueue PRIMARY KEY (JobId),
    CONSTRAINT UQ_ProcessingQueue_JobNo UNIQUE (JobNo),
    CONSTRAINT FK_ProcessingQueue_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents (DocumentId),
    CONSTRAINT CK_ProcessingQueue_JobType CHECK (JobType IN ('DOCUMENT_QUEUE', 'AI_EXTRACTION', 'MASTER_DATA_MAPPING', 'VALIDATION')),
    CONSTRAINT CK_ProcessingQueue_Status CHECK ([Status] IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRY_WAIT')),
    CONSTRAINT CK_ProcessingQueue_Attempts CHECK (Attempts >= 0)
);

-- worker หยิบงาน (BE-5)
CREATE INDEX IX_ProcessingQueue_Pick ON dbo.ProcessingQueue ([Status], NextRunAt) INCLUDE (LockedUntil);
CREATE INDEX IX_ProcessingQueue_Document ON dbo.ProcessingQueue (DocumentId, JobId DESC);
-- เอกสารหนึ่งมีงานค้างได้งานเดียว
CREATE UNIQUE INDEX UQ_ProcessingQueue_ActivePerDocument ON dbo.ProcessingQueue (DocumentId)
    WHERE [Status] IN ('QUEUED', 'RUNNING', 'RETRY_WAIT');

-- FK ของ AuditLogs.DocumentId ที่ค้างไว้ใน 0003 (แถวเดิมทุกแถวเป็น NULL)
ALTER TABLE dbo.AuditLogs WITH CHECK
    ADD CONSTRAINT FK_AuditLogs_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents (DocumentId);
