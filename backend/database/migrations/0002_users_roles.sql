-- 0002: ผู้ใช้และสิทธิ์ (DB_SCHEMA.md ข้อ 3) UserSessions สร้างใน BE-3

CREATE TABLE dbo.Roles (
    RoleId    tinyint      NOT NULL,
    RoleCode  varchar(20)  NOT NULL,
    RoleName  nvarchar(50) NOT NULL,
    CONSTRAINT PK_Roles PRIMARY KEY (RoleId),
    CONSTRAINT UQ_Roles_RoleCode UNIQUE (RoleCode),
    CONSTRAINT CK_Roles_RoleCode CHECK (RoleCode IN ('SALES', 'REVIEWER', 'APPROVER', 'ADMIN'))
);

CREATE TABLE dbo.Users (
    UserId              bigint IDENTITY(1,1) NOT NULL,
    UserNo              varchar(20)    NOT NULL,
    Username            varchar(50)    NOT NULL,
    FullName            nvarchar(200)  NOT NULL,
    Email               nvarchar(200)  NOT NULL,
    Department          nvarchar(100)  NOT NULL,
    PasswordHash        varchar(255)   NULL,
    AuthProvider        varchar(10)    NOT NULL CONSTRAINT DF_Users_AuthProvider DEFAULT ('LOCAL'),
    MustChangePassword  bit            NOT NULL CONSTRAINT DF_Users_MustChangePassword DEFAULT (1),
    [Status]            varchar(10)    NOT NULL CONSTRAINT DF_Users_Status DEFAULT ('ACTIVE'),
    FailedLoginCount    int            NOT NULL CONSTRAINT DF_Users_FailedLoginCount DEFAULT (0),
    LockedUntil         datetime2(3)   NULL,
    LastLoginAt         datetime2(3)   NULL,
    CreatedAt           datetime2(3)   NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CreatedBy           varchar(50)    NOT NULL,
    UpdatedAt           datetime2(3)   NOT NULL CONSTRAINT DF_Users_UpdatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedBy           varchar(50)    NOT NULL,
    CONSTRAINT PK_Users PRIMARY KEY (UserId),
    CONSTRAINT UQ_Users_UserNo UNIQUE (UserNo),
    CONSTRAINT UQ_Users_Username UNIQUE (Username),
    -- Username เก็บตัวพิมพ์เล็กเสมอ
    CONSTRAINT CK_Users_Username_Lower CHECK (Username = LOWER(Username) COLLATE Latin1_General_BIN2 AND LEN(Username) > 0),
    CONSTRAINT CK_Users_AuthProvider CHECK (AuthProvider IN ('LOCAL', 'AD')),
    CONSTRAINT CK_Users_Status CHECK ([Status] IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT CK_Users_FailedLoginCount CHECK (FailedLoginCount >= 0)
);

CREATE TABLE dbo.UserRoles (
    UserId      bigint       NOT NULL,
    RoleId      tinyint      NOT NULL,
    AssignedAt  datetime2(3) NOT NULL CONSTRAINT DF_UserRoles_AssignedAt DEFAULT (SYSUTCDATETIME()),
    AssignedBy  varchar(50)  NOT NULL,
    CONSTRAINT PK_UserRoles PRIMARY KEY (UserId, RoleId),
    CONSTRAINT FK_UserRoles_Users FOREIGN KEY (UserId) REFERENCES dbo.Users (UserId),
    CONSTRAINT FK_UserRoles_Roles FOREIGN KEY (RoleId) REFERENCES dbo.Roles (RoleId),
    -- Frontend รองรับ 1 คน 1 role ถ้าต่อไปให้หลาย role ค่อยลบ constraint นี้
    CONSTRAINT UQ_UserRoles_User UNIQUE (UserId)
);

CREATE INDEX IX_UserRoles_RoleId ON dbo.UserRoles (RoleId);
