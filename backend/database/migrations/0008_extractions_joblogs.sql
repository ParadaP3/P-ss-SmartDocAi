-- 0008: ผลอ่านเอกสารและ log ของงานในคิว (BE-5, DB_SCHEMA.md ข้อ 5 และ 7)
-- สร้างตารางใหม่สองตาราง ไม่แก้ตารางหรือข้อมูลเดิม
--
-- ย้อนกลับ (ไม่มี migration แบบ down ให้รันเองใน SSMS ก่อนเปิด worker หรือหลังหยุด worker แล้ว):
--   DROP TABLE dbo.JobLogs;
--   DROP TABLE dbo.DocumentExtractions;
--   DELETE FROM dbo.SchemaMigrations WHERE [Version] = '0008';
-- ผลอ่านที่บันทึกแล้วจะหายไปด้วย เอกสารที่ worker ทำไปแล้วยังคงสถานะเดิม (NEED_MAPPING, NEED_REVIEW, ERROR ฯลฯ)

-- 1) ผลอ่านเอกสารแต่ละครั้ง: ผลดิบจาก AI (ห้ามแก้) และผลที่ผ่าน Zod
CREATE TABLE dbo.DocumentExtractions (
    ExtractionId      bigint IDENTITY(1,1) NOT NULL,
    DocumentId        bigint         NOT NULL,
    AttemptNo         int            NOT NULL,
    -- MOCK = ค่าจาก MockAiProvider ไม่ได้อ่านจาก AI จริง (BE-6 ค้นจากค่านี้เพื่ออ่านใหม่)
    Provider          varchar(30)    NOT NULL,
    Model             varchar(100)   NOT NULL,
    PromptVersion     varchar(20)    NOT NULL,
    SchemaVersion     varchar(20)    NOT NULL,
    SourceKind        varchar(10)    NOT NULL,
    ExtractedText     nvarchar(max)  NULL,
    RawResponse       nvarchar(max)  NULL,
    ParsedJson        nvarchar(max)  NULL,
    SchemaValid       bit            NOT NULL,
    Confidence        decimal(5,2)   NULL,
    InputTokens       int            NULL,
    OutputTokens      int            NULL,
    EstimatedCostUsd  decimal(12,6)  NULL,
    DurationMs        int            NULL,
    ErrorMessage      nvarchar(1000) NULL,
    CreatedAt         datetime2(3)   NOT NULL CONSTRAINT DF_DocumentExtractions_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_DocumentExtractions PRIMARY KEY (ExtractionId),
    CONSTRAINT UQ_DocumentExtractions_Attempt UNIQUE (DocumentId, AttemptNo),
    CONSTRAINT FK_DocumentExtractions_Documents FOREIGN KEY (DocumentId) REFERENCES dbo.Documents (DocumentId),
    CONSTRAINT CK_DocumentExtractions_Provider CHECK (Provider IN ('MOCK', 'CLAUDE')),
    CONSTRAINT CK_DocumentExtractions_SourceKind CHECK (SourceKind IN ('DIGITAL', 'SCANNED', 'IMAGE')),
    CONSTRAINT CK_DocumentExtractions_ParsedJson CHECK (ParsedJson IS NULL OR ISJSON(ParsedJson) = 1),
    -- ผ่าน schema = ต้องมี ParsedJson
    CONSTRAINT CK_DocumentExtractions_Valid CHECK (SchemaValid = 0 OR ParsedJson IS NOT NULL),
    CONSTRAINT CK_DocumentExtractions_Confidence CHECK (Confidence IS NULL OR (Confidence >= 0 AND Confidence <= 100)),
    CONSTRAINT CK_DocumentExtractions_AttemptNo CHECK (AttemptNo >= 1)
);

-- ค้นเอกสารที่อ่านด้วย Mock เพื่ออ่านใหม่ตอน BE-6
CREATE INDEX IX_DocumentExtractions_Provider ON dbo.DocumentExtractions (Provider, DocumentId);

-- 2) Processing Log ในหน้า Processing Monitor (QueueType บอกว่า JobId ชี้ตารางไหน จึงไม่มี FK)
CREATE TABLE dbo.JobLogs (
    JobLogId   bigint IDENTITY(1,1) NOT NULL,
    QueueType  varchar(10)    NOT NULL,
    JobId      bigint         NOT NULL,
    [Level]    varchar(5)     NOT NULL,
    [Message]  nvarchar(1000) NOT NULL,
    LoggedAt   datetime2(3)   NOT NULL CONSTRAINT DF_JobLogs_LoggedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_JobLogs PRIMARY KEY (JobLogId),
    CONSTRAINT CK_JobLogs_QueueType CHECK (QueueType IN ('PROCESSING', 'POSTING')),
    CONSTRAINT CK_JobLogs_Level CHECK ([Level] IN ('INFO', 'WARN', 'ERROR'))
);

CREATE INDEX IX_JobLogs_Job ON dbo.JobLogs (QueueType, JobId, JobLogId);
