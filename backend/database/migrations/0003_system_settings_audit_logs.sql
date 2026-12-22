-- 0003: ค่าระบบและ Audit Trail (DB_SCHEMA.md ข้อ 9)

CREATE TABLE dbo.SystemSettings (
    SettingKey    varchar(100)  NOT NULL,
    SettingValue  nvarchar(max) NOT NULL,
    UpdatedBy     varchar(50)   NOT NULL,
    UpdatedAt     datetime2(3)  NOT NULL CONSTRAINT DF_SystemSettings_UpdatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT PK_SystemSettings PRIMARY KEY (SettingKey),
    CONSTRAINT CK_SystemSettings_Json CHECK (ISJSON(SettingValue) = 1)
);

CREATE TABLE dbo.AuditLogs (
    AuditLogId  bigint IDENTITY(1,1) NOT NULL,
    LoggedAt    datetime2(3)   NOT NULL CONSTRAINT DF_AuditLogs_LoggedAt DEFAULT (SYSUTCDATETIME()),
    Username    varchar(50)    NOT NULL,
    [Action]    varchar(20)    NOT NULL,
    -- FK ไป Documents เพิ่มใน migration ของ BE-4
    DocumentId  bigint         NULL,
    FieldName   nvarchar(200)  NULL,
    OldValue    nvarchar(1000) NULL,
    NewValue    nvarchar(1000) NULL,
    Result      varchar(7)     NOT NULL,
    Remark      nvarchar(1000) NULL,
    RequestId   varchar(50)    NULL,
    IpAddress   varchar(45)    NULL,
    CONSTRAINT PK_AuditLogs PRIMARY KEY (AuditLogId),
    CONSTRAINT CK_AuditLogs_Result CHECK (Result IN ('SUCCESS', 'FAILED', 'WARNING')),
    CONSTRAINT CK_AuditLogs_Action CHECK ([Action] IN (
        'LOGIN', 'LOGOUT', 'UPLOAD', 'AI_EXTRACT', 'MAPPING', 'EDIT', 'VALIDATE', 'SUBMIT',
        'APPROVE', 'REJECT', 'RETURN', 'AUTO_APPROVED', 'POST_SAP', 'VERIFY_SAP', 'RETRY',
        'USER', 'SETTINGS', 'DOWNLOAD'))
);

CREATE INDEX IX_AuditLogs_LoggedAt ON dbo.AuditLogs (LoggedAt DESC);
CREATE INDEX IX_AuditLogs_Document ON dbo.AuditLogs (DocumentId, LoggedAt DESC) WHERE DocumentId IS NOT NULL;
CREATE INDEX IX_AuditLogs_Username ON dbo.AuditLogs (Username, LoggedAt DESC);
CREATE INDEX IX_AuditLogs_Action ON dbo.AuditLogs ([Action], LoggedAt DESC);
GO

-- Audit Log แก้หรือลบไม่ได้ ใช้ trigger แทน DENY เพราะ DENY ไม่มีผลกับ user ที่เป็น db_owner
-- (ถ้าแยก DB user ของแอปเป็นสิทธิ์น้อยใน BE-11 ให้ DENY UPDATE, DELETE เพิ่มด้วย)
CREATE TRIGGER dbo.TR_AuditLogs_Immutable
ON dbo.AuditLogs
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51000, N'AuditLogs แก้ไขหรือลบไม่ได้', 1;
END;
