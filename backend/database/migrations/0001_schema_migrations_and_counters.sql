-- 0001: ตารางพื้นฐานของระบบ
-- SchemaMigrations ถูกสร้างโดย scripts/migrate.ts ก่อนรันไฟล์นี้ (ต้องมีก่อนจึงบันทึกว่ารันแล้วได้)
-- ไฟล์นี้สร้าง NumberCounters สำหรับเลขเอกสาร (DB_SCHEMA.md ข้อ 9)

CREATE TABLE dbo.NumberCounters (
    Prefix      varchar(10) NOT NULL,
    [Year]      smallint    NOT NULL,
    LastNumber  int         NOT NULL CONSTRAINT DF_NumberCounters_LastNumber DEFAULT (0),
    CONSTRAINT PK_NumberCounters PRIMARY KEY (Prefix, [Year]),
    CONSTRAINT CK_NumberCounters_LastNumber CHECK (LastNumber >= 0)
);
