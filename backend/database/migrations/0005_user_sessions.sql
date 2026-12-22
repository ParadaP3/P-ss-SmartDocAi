-- 0005: session การ login (DB_SCHEMA.md ข้อ 3) ใช้แทน JWT เพื่อยกเลิกได้ทันที
-- เก็บเฉพาะ SHA256 ของ token ไม่เก็บ token จริง

CREATE TABLE dbo.UserSessions (
    SessionId   bigint IDENTITY(1,1) NOT NULL,
    TokenHash   binary(32)    NOT NULL,
    UserId      bigint        NOT NULL,
    Remember    bit           NOT NULL,
    CreatedAt   datetime2(3)  NOT NULL CONSTRAINT DF_UserSessions_CreatedAt DEFAULT (SYSUTCDATETIME()),
    LastSeenAt  datetime2(3)  NOT NULL CONSTRAINT DF_UserSessions_LastSeenAt DEFAULT (SYSUTCDATETIME()),
    ExpiresAt   datetime2(3)  NOT NULL,
    RevokedAt   datetime2(3)  NULL,
    -- LOGOUT, USER_INACTIVE, ROLE_CHANGED, PASSWORD_RESET, PASSWORD_CHANGED
    RevokeReason varchar(20)  NULL,
    IpAddress   varchar(45)   NULL,
    UserAgent   nvarchar(300) NULL,
    CONSTRAINT PK_UserSessions PRIMARY KEY (SessionId),
    CONSTRAINT UQ_UserSessions_TokenHash UNIQUE (TokenHash),
    CONSTRAINT FK_UserSessions_Users FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId),
    CONSTRAINT CK_UserSessions_Expires CHECK (ExpiresAt > CreatedAt)
);

CREATE INDEX IX_UserSessions_UserActive ON dbo.UserSessions (UserId) WHERE RevokedAt IS NULL;
CREATE INDEX IX_UserSessions_ExpiresAt ON dbo.UserSessions (ExpiresAt);
