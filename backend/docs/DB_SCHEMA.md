# Database Schema

> สถานะ: อนุมัติแล้ว 2026-12-21 · BE-2 (2026-12-22) สร้างตารางของ BE-2 ใน `PASS_AI_SO_DEV` แล้ว (migration 0001–0004) · BE-4 เขียน migration 0006 (Documents, DocumentFiles, ProcessingQueue) แล้ว ยังไม่ได้รัน · BE-5 (2026-12-24) รัน migration 0008 (DocumentExtractions, JobLogs) แล้ว
> เป้าหมาย: SQL Server 2019 Standard, Database แยกจาก SAP ชื่อ `PASS_AI_SO_DEV` สำหรับ Dev
> รหัส `Q-..` ดู [ARCHITECTURE.md](ARCHITECTURE.md) ข้อ 7

## 1. ข้อตกลงร่วม

| เรื่อง | ข้อกำหนด |
|---|---|
| PK | `bigint IDENTITY` ใช้ภายในเท่านั้น API ใช้รหัสที่คนอ่านได้ (`DocumentNo`, `SalesOrderNo` ฯลฯ) ซึ่งเป็น Unique |
| ข้อความ | `nvarchar` ทุกช่องที่อาจมีภาษาไทย รหัสและสถานะใช้ `varchar` |
| วันเวลา | `datetime2(3)` เก็บ UTC ค่าเริ่มต้น `SYSUTCDATETIME()` วันที่ในเอกสารใช้ `date` |
| จำนวนและราคา | `decimal(19,6)` ยอดเงิน `decimal(19,4)` ห้ามใช้ `float` หรือ `money` |
| สถานะ | `varchar(20)` + CHECK ตามค่าใน `frontend/src/types` |
| JSON | `nvarchar(max)` + `CHECK (ISJSON(...) = 1)` สำหรับ object/array ถ้าเก็บค่าเดี่ยวได้ (เช่น SystemSettings) ดูสูตรใน SystemSettings เพราะ `ISJSON` ของ SQL Server 2019 ไม่รับ scalar |
| FK | `ON DELETE NO ACTION` ทั้งหมด ไม่ลบข้อมูลธุรกิจจริง ใช้สถานะแทน |
| Collation | ใช้ตาม Server (ตรวจด้วย `SERVERPROPERTY('Collation')` ใน BE-2) เพื่อเลี่ยงปัญหากับ tempdb |
| Snapshot | เปิด `READ_COMMITTED_SNAPSHOT` เพื่อไม่ให้หน้าจอรอ lock ของ worker |

ข้อควรระวังของ driver `mssql` (ยืนยันด้วย test ใน BE-2):
- `decimal` ถูกแปลงเป็น JavaScript `number` ค่าที่จะนำไปคำนวณให้ `CONVERT(varchar(40), ...)` ใน SELECT แล้วสร้าง `Decimal` จาก string
- `bigint` คืนเป็น string, `rowversion` คืนเป็น Buffer (ส่งใน API เป็น hex)
- Filtered index ต้องใช้ `QUOTED_IDENTIFIER ON` ให้รัน migration ผ่าน `npm run migrate` ไม่ใช่ `sqlcmd` ที่ค่าเริ่มต้นเป็น OFF

ในตารางด้านล่าง: **N** = NOT NULL, `?` = NULL ได้

## 2. ความสัมพันธ์หลัก

```mermaid
erDiagram
  Users ||--o{ UserRoles : has
  Roles ||--o{ UserRoles : has
  Users ||--o{ UserSessions : opens
  Users ||--o{ Documents : uploads
  Documents ||--|| DocumentFiles : stores
  Documents ||--o{ DocumentExtractions : "AI result"
  Documents ||--o| SalesOrderHeader : becomes
  SalesOrderHeader ||--|{ SalesOrderLines : has
  Documents ||--o{ DocumentVersions : history
  Documents ||--o{ ValidationResults : checked
  Documents ||--o{ ProcessingQueue : jobs
  Documents ||--o{ Approvals : rounds
  Approvals ||--o| PostingQueue : creates
  PostingQueue ||--o{ SAPPostings : attempts
```

## 3. ผู้ใช้และสิทธิ์ (BE-2, BE-3)

### Users
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| UserId | bigint IDENTITY | N | **PK** |
| UserNo | varchar(20) | N | API `id` เช่น `USR-01` **UQ** |
| Username | varchar(50) | N | ตัวพิมพ์เล็ก **UQ** เปลี่ยนไม่ได้ |
| FullName | nvarchar(200) | N | |
| Email | nvarchar(200) | N | |
| Department | nvarchar(100) | N | |
| PasswordHash | varchar(255) | ? | NULL = ยังไม่ตั้งรหัสผ่าน หรือใช้ AD |
| AuthProvider | varchar(10) | N | `LOCAL` / `AD` ค่าเริ่มต้น `LOCAL` |
| MustChangePassword | bit | N | ค่าเริ่มต้น 1 |
| Status | varchar(10) | N | CHECK `ACTIVE`, `INACTIVE` |
| FailedLoginCount | int | N | ค่าเริ่มต้น 0 |
| LockedUntil | datetime2(3) | ? | |
| LastLoginAt | datetime2(3) | ? | |
| CreatedAt / CreatedBy | datetime2(3) / varchar(50) | N | |
| UpdatedAt / UpdatedBy | datetime2(3) / varchar(50) | N | |

### Roles
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| RoleId | tinyint | N | **PK** |
| RoleCode | varchar(20) | N | **UQ** CHECK `SALES`, `REVIEWER`, `APPROVER`, `ADMIN` |
| RoleName | nvarchar(50) | N | |

### UserRoles
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| UserId | bigint | N | **PK** (UserId, RoleId), **FK** Users |
| RoleId | tinyint | N | **FK** Roles |
| AssignedAt / AssignedBy | datetime2(3) / varchar(50) | N | |

**UQ** `UQ_UserRoles_User (UserId)` เพราะ Frontend รองรับ 1 คน 1 role ถ้าต่อไปให้หลาย role ค่อยลบ constraint นี้

### UserSessions *(เพิ่มจากข้อ 7: ใช้ยกเลิก token ได้จริง)*
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| SessionId | bigint IDENTITY | N | **PK** |
| TokenHash | binary(32) | N | SHA256 ของ token **UQ** ไม่เก็บ token จริง |
| UserId | bigint | N | **FK** Users |
| Remember | bit | N | |
| CreatedAt, LastSeenAt | datetime2(3) | N | |
| ExpiresAt | datetime2(3) | N | |
| RevokedAt | datetime2(3) | ? | logout, ปิดบัญชี, เปลี่ยน role, reset password |
| IpAddress / UserAgent | varchar(45) / nvarchar(300) | ? | |

**IX** `(UserId) WHERE RevokedAt IS NULL`, `(ExpiresAt)` สำหรับลบรายการเก่า

## 4. เอกสาร (BE-4, BE-5)

### Documents
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| DocumentId | bigint IDENTITY | N | **PK** |
| DocumentNo | varchar(20) | N | API `id` เช่น `DOC-2026-0001` **UQ** |
| FileName | nvarchar(260) | N | ตัด path และอักขระควบคุมออก |
| FileType | varchar(4) | N | CHECK `PDF`, `JPG`, `JPEG`, `PNG` |
| MimeType | varchar(50) | N | จาก signature ไม่ใช่จาก client |
| FileSize | int | N | CHECK > 0 และ <= 20971520 |
| Sha256 | binary(32) | N | **UQ** `UQ_Documents_Sha256` เฉพาะ `WHERE Status <> 'REJECTED' AND Status <> 'CANCELLED'` (0007) |
| Status | varchar(20) | N | CHECK 19 ค่า (0007 เพิ่ม `CANCELLED`) |
| CustomerNameFromDocument | nvarchar(200) | ? | API `customerName` ใช้เป็น key ของ mapping **ห้ามแก้ตาม SO** |
| CustomerTaxIdFromDocument | varchar(20) | ? | |
| CardCode | nvarchar(15) | ? | API `customerId` ปรับตาม SO เมื่อบันทึก |
| CustomerPo | nvarchar(100) | ? | ปรับตาม SO เมื่อบันทึก |
| DocumentTotal | decimal(19,4) | ? | |
| AiConfidence | decimal(5,2) | ? | CHECK 0 ถึง 100 |
| ProcessingTimeSec | int | ? | |
| SubmittedBy / SubmittedAt | varchar(50) / datetime2(3) | ? | รอบล่าสุด |
| ApprovedBy / ApprovedAt | nvarchar(100) / datetime2(3) | ? | รอบล่าสุด ข้อมูลจริงอยู่ที่ Approvals |
| RejectReason / ReturnReason | nvarchar(500) | ? | |
| ErrorMessage | nvarchar(1000) | ? | ข้อความที่แสดงผู้ใช้ได้ |
| CancelReason / CancelledBy / CancelledAt | nvarchar(500) / varchar(50) / datetime2(3) | ? | ยกเลิกเอกสาร (0007) CHECK `CK_Documents_Cancel`: มีครบทั้งสามค่าเมื่อ `CANCELLED` เท่านั้น |
| UploadedByUserId | bigint | N | **FK** Users |
| UploadedAt | datetime2(3) | N | |
| UpdatedAt | datetime2(3) | N | |
| RowVer | rowversion | N | |

**IX** `(Status, UploadedAt DESC)`, `(UploadedAt DESC)`, `(UploadedByUserId, UploadedAt DESC)`, `(CardCode, CustomerPo)`, `(Sha256)` สำหรับหาไฟล์ซ้ำรวมเอกสาร `REJECTED`
`REJECTED` และ `CANCELLED` ต้องเป็นสถานะสุดท้าย ถ้าเปิดกลับได้อาจชนกับไฟล์เดิมที่อัปโหลดใหม่แล้ว
ยกเลิกเอกสารไม่ลบแถวใน Documents หรือ DocumentFiles (STATE_MACHINE #37)
เปลี่ยน `Status` ผ่าน state machine เท่านั้น ด้วย `UPDATE ... WHERE DocumentId = @id AND Status = @from` แล้วตรวจว่ามีผล 1 แถว
`salesOrderId` ใน API ได้จาก join `SalesOrderHeader`

### DocumentFiles
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| DocumentId | bigint | N | **PK**, **FK** Documents (1:1) |
| Content | varbinary(max) | N | CHECK `DATALENGTH(Content) > 0` |
| CreatedAt | datetime2(3) | N | |

ไม่ JOIN ตารางนี้ใน query รายการ แนะนำวางบน filegroup แยก (`FG_FILES`) เพื่อให้ backup และย้าย disk ได้ภายหลัง

### DocumentExtractions
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| ExtractionId | bigint IDENTITY | N | **PK** |
| DocumentId | bigint | N | **FK** Documents |
| AttemptNo | int | N | **UQ** (DocumentId, AttemptNo) |
| Provider / Model | varchar(30) / varchar(100) | N | `MOCK` / `CLAUDE` |
| PromptVersion / SchemaVersion | varchar(20) | N | เทียบผลย้อนหลังได้ |
| SourceKind | varchar(10) | N | CHECK `DIGITAL`, `SCANNED`, `IMAGE` |
| ExtractedText | nvarchar(max) | ? | จาก PDF parser |
| RawResponse | nvarchar(max) | ? | ผล AI ต้นฉบับ ห้ามแก้ |
| ParsedJson | nvarchar(max) | ? | ผลที่ผ่าน Zod, ISJSON |
| SchemaValid | bit | N | |
| Confidence | decimal(5,2) | ? | |
| InputTokens / OutputTokens | int | ? | BE-6 |
| EstimatedCostUsd | decimal(12,6) | ? | BE-6 |
| DurationMs | int | ? | |
| ErrorMessage | nvarchar(1000) | ? | |
| CreatedAt | datetime2(3) | N | |

### DocumentVersions (BE-8)
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| VersionId | bigint IDENTITY | N | **PK** |
| DocumentId | bigint | N | **FK** Documents |
| VersionNo | int | N | **UQ** (DocumentId, VersionNo) เริ่ม 1 = ผลจาก AI + mapping |
| Source | varchar(20) | N | CHECK `EXTRACTION`, `MAPPING`, `SAVE_DRAFT`, `SUBMIT`, `CONFIRM_POST` |
| BeforeJson | nvarchar(max) | ? | NULL ที่ version แรก |
| AfterJson | nvarchar(max) | N | |
| ChangedFields | nvarchar(max) | ? | JSON `[{ fieldName, oldValue, newValue }]` |
| ChangedBy / ChangedAt | varchar(50) / datetime2(3) | N | |

## 5. Sales Order (BE-8)

### SalesOrderHeader
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| SalesOrderId | bigint IDENTITY | N | **PK** |
| SalesOrderNo | varchar(20) | N | API `id` เช่น `SO-0001` **UQ** |
| DocumentId | bigint | N | **FK** Documents, **UQ** (1 เอกสาร = 1 SO) |
| Status | varchar(20) | N | CHECK `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `POSTED`, `FAILED`, `CANCELLED` |
| CardCode | nvarchar(15) | ? | |
| CardName | nvarchar(200) | ? | |
| NumAtCard | nvarchar(100) | ? | |
| DocDate, DocDueDate, TaxDate | date | ? | |
| DocCurrency | varchar(3) | ? | |
| PaymentTerms | nvarchar(100) | ? | |
| Branch | nvarchar(100) | ? | |
| ShipToAddress | nvarchar(500) | ? | |
| Comments | nvarchar(254) | ? | หน้าเว็บจำกัด 254 |
| PriceMode | varchar(15) | N | CHECK `EXCLUDE_VAT`, `INCLUDE_VAT` |
| OriginalDocumentTotal | decimal(19,4) | ? | จากเอกสาร NULL = AI อ่านไม่ได้ |
| Subtotal, DiscountAmount, NetAmount, VatAmount, GrandTotal | decimal(19,4) | N | Server คำนวณ |
| LowConfidenceFields | nvarchar(1000) | ? | JSON array |
| CurrentVersionNo | int | N | ตรงกับ DocumentVersions ล่าสุด |
| SapDocEntry / SapDocNum | int | ? | ตั้งพร้อมกันเมื่อ POSTED |
| PostedAt | datetime2(3) | ? | |
| CreatedAt, UpdatedAt | datetime2(3) | N | |
| UpdatedBy | varchar(50) | N | |
| **RowVer** | **rowversion** | N | optimistic locking API `rowVersion` |

**IX** `(CardCode, NumAtCard) INCLUDE (DocumentId, Status)` สำหรับตรวจ PO ซ้ำ, `(Status, PostedAt DESC)`
**UQ** `(SapDocEntry) WHERE SapDocEntry IS NOT NULL`
ไม่ทำ Unique ที่ `(CardCode, NumAtCard)` จนกว่าจะตอบ BUSINESS_RULES ข้อ 1

**กติกา RowVer**
- `UPDATE ... WHERE SalesOrderId = @id AND RowVer = @rowVersion` ไม่มีผลสักแถว = 409
- แก้เฉพาะ Lines ต้อง UPDATE Header ด้วยทุกครั้ง ไม่เช่นนั้น RowVer ไม่เปลี่ยน
- ผล Validation เก็บคนละตาราง เพื่อไม่ให้การกด Validate ทำให้ Save ครั้งต่อไปได้ 409

### SalesOrderLines
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| SalesOrderLineId | bigint IDENTITY | N | **PK** |
| SalesOrderId | bigint | N | **FK** SalesOrderHeader |
| LineNum | int | N | **UQ** (SalesOrderId, LineNum) เริ่มที่ 1 (SAP เริ่ม 0 แปลงตอนส่ง) |
| CustomerItemCode | nvarchar(100) | ? | |
| CustomerItemDescription | nvarchar(500) | ? | ข้อความเดิมจากเอกสาร |
| ItemCode | nvarchar(50) | ? | |
| ItemDescription | nvarchar(200) | ? | |
| Quantity, UnitPrice, GrossPrice | decimal(19,6) | ? | |
| SourceQuantity, SourceUnitPrice, SourceUoM | decimal(19,6) ×2, nvarchar(20) | ? | ค่าจากเอกสารก่อนคูณ Conversion Factor |
| ConversionFactor | decimal(19,6) | N | ค่าเริ่มต้น 1 ป้องกันแปลงหน่วยซ้ำ |
| UoM | nvarchar(20) | ? | |
| WarehouseCode | nvarchar(8) | ? | |
| DiscountPercent | decimal(9,6) | N | ค่าเริ่มต้น 0 |
| VatGroup | nvarchar(8) | ? | |
| LineTotal | decimal(19,4) | N | Server คำนวณ |
| LowConfidenceFields | nvarchar(1000) | ? | JSON array |

ไม่ใส่ CHECK ที่ Quantity หรือ Price เพราะ Draft ต้องเก็บค่าที่ยังผิดได้ การตรวจอยู่ใน Validation

### ValidationResults
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| ValidationResultId | bigint IDENTITY | N | **PK** |
| RunId | uniqueidentifier | N | กลุ่มของการตรวจครั้งเดียวกัน |
| DocumentId | bigint | N | **FK** Documents |
| VersionNo | int | ? | NULL = ตรวจ draft ที่ยังไม่บันทึก |
| Stage | varchar(15) | N | CHECK `WORKER`, `REVIEW`, `SUBMIT`, `APPROVE`, `PRE_POST` |
| Category | varchar(20) | N | CHECK 8 ค่าตาม `ValidationCategory` |
| Level | varchar(7) | N | CHECK `PASS`, `WARNING`, `ERROR` |
| Message | nvarchar(500) | N | |
| LineNum / Field | int / varchar(50) | ? | |
| IsStale | bit | N | ตั้ง 1 เมื่อ mapping หรือ SO เปลี่ยน |
| RunBy / RunAt | varchar(50) / datetime2(3) | N | |

**IX** `(DocumentId, RunAt DESC)`, `(RunId)`

## 6. Mapping และ SAP Cache (BE-7)

### CustomerMappings
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| CustomerMappingId | bigint IDENTITY | N | **PK** |
| MappingNo | varchar(20) | N | `CMAP-001` **UQ** |
| CustomerNameFromDocument | nvarchar(200) | N | |
| NormalizedName | nvarchar(200) | N | trim, ยุบช่องว่าง, ตัวพิมพ์เล็ก **UQ** |
| CustomerTaxId | varchar(20) | N | ค่าว่างได้ |
| SapCardCode | nvarchar(15) | ? | NULL ได้เฉพาะ `PENDING` |
| Status | varchar(10) | N | CHECK `ACTIVE`, `INACTIVE`, `PENDING` |
| CreatedAt / CreatedBy, UpdatedAt / UpdatedBy | datetime2(3) / varchar(50) | N | |

**IX** `(CustomerTaxId) WHERE CustomerTaxId <> ''` Tax ID เดียวมีหลายชื่อหรือหลายสาขาได้ จึงไม่ Unique
**CHECK** `Status <> 'ACTIVE' OR SapCardCode IS NOT NULL`

### ItemMappings
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| ItemMappingId | bigint IDENTITY | N | **PK** |
| MappingNo | varchar(20) | N | `IMAP-001` **UQ** |
| CardCode | nvarchar(15) | N | API `customerId` |
| CustomerItemCode | nvarchar(100) | N | |
| NormalizedItemCode | nvarchar(100) | N | **UQ** (CardCode, NormalizedItemCode) |
| CustomerItemDescription | nvarchar(500) | N | |
| SapItemCode | nvarchar(50) | ? | NULL ได้เฉพาะ `PENDING` |
| UoM | nvarchar(20) | N | |
| ConversionFactor | decimal(19,6) | N | CHECK > 0 |
| Status | varchar(10) | N | CHECK เหมือน CustomerMappings |
| CreatedAt / CreatedBy, UpdatedAt / UpdatedBy | datetime2(3) / varchar(50) | N | |

ชื่อลูกค้าและชื่อสินค้าของ SAP อ่านจาก cache ไม่เก็บซ้ำ

### MappingHistory *(เพิ่ม: หน้า Mapping History ใช้)*
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| MappingHistoryId | bigint IDENTITY | N | **PK** |
| MappingType | varchar(10) | N | CHECK `CUSTOMER`, `ITEM` |
| MappingId | bigint | N | ชี้ตาม MappingType จึงไม่มี FK |
| Action | nvarchar(200) | N | |
| OldValue / NewValue | nvarchar(500) | ? | |
| ChangedBy / ChangedAt | varchar(50) / datetime2(3) | N | |

**IX** `(MappingType, MappingId, ChangedAt DESC)`

### SAP Cache *(เพิ่ม: อ่านจาก SAP เท่านั้น)*
ทุกตารางมี `IsActive bit N`, `SyncedAt datetime2(3) N` ชื่อ field ใน SAP ต้องยืนยันกับ Service Layer จริงใน BE-7

| Table | PK | Column อื่น |
|---|---|---|
| SapBusinessPartners | CardCode nvarchar(15) | CardName nvarchar(200), TaxId varchar(20), Branch nvarchar(100), Address nvarchar(500), PaymentTermsCode int, Currency varchar(3) (**IX** TaxId, CardName) |
| SapItems | ItemCode nvarchar(50) | ItemName nvarchar(200), UoM nvarchar(20), DefaultWarehouse nvarchar(8), UnitPrice decimal(19,6), VatGroup nvarchar(8) (**IX** ItemName) |
| SapWarehouses | WarehouseCode nvarchar(8) | WarehouseName nvarchar(100), BranchId int |
| SapVatGroups | VatGroup nvarchar(8) | Name nvarchar(100), Rate decimal(9,6) |
| SapPaymentTerms | PaymentTermsCode int | Name nvarchar(100) |
| SapUoms | UoMCode nvarchar(20) | Name nvarchar(100) |
| SapPriceLists | PriceListNo int | Name nvarchar(100), IsGrossPrice bit |
| SapBranches | BranchId int | Name nvarchar(100) |
| SapSyncState | EntityName varchar(30) | LastStartedAt, LastSucceededAt datetime2(3), RowCount int, LastError nvarchar(1000) |

ไม่ทำ FK จาก SO หรือ Mapping ไป cache เพราะค่าใน Draft อาจยังผิด และ cache ถูกแทนที่ได้

## 7. Queue (BE-4, BE-5, BE-9)

### ProcessingQueue
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| JobId | bigint IDENTITY | N | **PK** |
| JobNo | varchar(20) | N | `JOB-0001` **UQ** |
| DocumentId | bigint | N | **FK** Documents |
| JobType | varchar(25) | N | CHECK `DOCUMENT_QUEUE`, `AI_EXTRACTION`, `MASTER_DATA_MAPPING`, `VALIDATION` |
| Status | varchar(15) | N | CHECK `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `RETRY_WAIT`, `CANCELLED` (0007: งานของเอกสารที่ถูกยกเลิก worker ไม่หยิบ) |
| Attempts | int | N | ค่าเริ่มต้น 0 API `retryCount` |
| NextRunAt | datetime2(3) | N | |
| LockedBy / LockedUntil | varchar(100) / datetime2(3) | ? | lease ต่ออายุระหว่างทำงาน |
| StartedAt / CompletedAt | datetime2(3) | ? | |
| ErrorMessage | nvarchar(1000) | ? | |
| CreatedAt | datetime2(3) | N | |

**IX** `(Status, NextRunAt) INCLUDE (LockedUntil)` สำหรับหยิบงาน, `(DocumentId, JobId DESC)`
**UQ** `(DocumentId) WHERE Status IN ('QUEUED','RUNNING','RETRY_WAIT')` เอกสารหนึ่งมีงานค้างได้งานเดียว

### PostingQueue
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| PostingJobId | bigint IDENTITY | N | **PK** |
| JobNo | varchar(20) | N | `PST-0001` **UQ** |
| DocumentId | bigint | N | **FK** Documents |
| ApprovalId | bigint | N | **FK** Approvals, **UQ** (1 การอนุมัติ = 1 งานส่ง) |
| **IntegrationId** | varchar(50) | N | **UQ** `UQ_PostingQueue_IntegrationId` = `{DocumentNo}-A{ApprovalVersion}` |
| Status | varchar(15) | N | CHECK `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `RETRY_WAIT`, `POSTING_UNKNOWN`, `CANCELLED` |
| Attempts, NextRunAt, LockedBy, LockedUntil, StartedAt, CompletedAt, ErrorMessage, CreatedAt | | | เหมือน ProcessingQueue |

**IX** `(Status, NextRunAt)`
**UQ** `(DocumentId) WHERE Status IN ('QUEUED','RUNNING','RETRY_WAIT','POSTING_UNKNOWN')` งานที่ไม่รู้ผลจะกันไม่ให้สร้างงานใหม่
Retry ใช้แถวและ IntegrationId เดิม ถ้าอนุมัติรอบใหม่จะได้ IntegrationId ใหม่ ดังนั้นการค้นใน SAP ต้องค้นทุก IntegrationId ของเอกสาร และ CardCode + NumAtCard
`CANCELLED` ส่งออกไปเป็น `CANCELLED` ตรง ๆ (`JobStatus` ของ Frontend มีค่านี้ตั้งแต่ OC-10 2026-12-24) หน้าเว็บแสดงป้าย "ยกเลิกแล้ว"

### JobLogs *(เพิ่ม: Processing Log ในหน้า Monitor)*
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| JobLogId | bigint IDENTITY | N | **PK** |
| QueueType | varchar(10) | N | CHECK `PROCESSING`, `POSTING` |
| JobId | bigint | N | ชี้ตาม QueueType จึงไม่มี FK |
| Level | varchar(5) | N | CHECK `INFO`, `WARN`, `ERROR` |
| Message | nvarchar(1000) | N | ห้ามมี secret หรือ session ของ SAP |
| LoggedAt | datetime2(3) | N | |

**IX** `(QueueType, JobId, JobLogId)`

## 8. Approval และ SAP Posting (BE-9, BE-10)

### Approvals
หนึ่งแถว = หนึ่งรอบการขออนุมัติ
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| ApprovalId | bigint IDENTITY | N | **PK** |
| DocumentId | bigint | N | **FK** Documents |
| ApprovalVersion | int | N | **UQ** (DocumentId, ApprovalVersion) เพิ่มทุกครั้งที่ Submit |
| ApprovalType | varchar(6) | N | CHECK `MANUAL`, `AUTO` |
| Status | varchar(10) | N | CHECK `PENDING`, `APPROVED`, `REJECTED`, `RETURNED`, `REVOKED` |
| DocumentVersionNo | int | N | version ของ SO ที่ส่งขออนุมัติ |
| SnapshotJson | nvarchar(max) | N | SO ณ ตอน Submit ใช้สร้าง payload |
| SnapshotHash | binary(32) | N | ตรวจก่อน Approve และก่อนส่ง SAP |
| GrandTotal | decimal(19,4) | N | |
| SubmittedBy / SubmittedAt | varchar(50) / datetime2(3) | N | AUTO = ผู้กด Confirm & Post (API `confirmedBy`) |
| DecidedBy | nvarchar(100) | ? | AUTO = `AUTO (Approval ปิด)` ตามที่ Frontend แสดง |
| DecidedAt | datetime2(3) | ? | |
| Comment | nvarchar(500) | ? | บังคับเมื่อ REJECTED, RETURNED, REVOKED |

**UQ** `(DocumentId) WHERE Status = 'PENDING'`, `(DocumentId) WHERE Status = 'APPROVED'`
**IX** `(Status, SubmittedAt)`

### SAPPostings
หนึ่งแถว = หนึ่งครั้งที่เรียก `POST /Orders`
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| SapPostingId | bigint IDENTITY | N | **PK** |
| PostingJobId | bigint | N | **FK** PostingQueue |
| DocumentId | bigint | N | **FK** Documents |
| AttemptNo | int | N | **UQ** (PostingJobId, AttemptNo) |
| IntegrationId | varchar(50) | N | |
| CompanyDb | varchar(50) | N | ยืนยันย้อนหลังว่าส่งไปที่ไหน |
| Status | varchar(10) | N | CHECK `SENDING`, `SUCCESS`, `FAILED`, `UNKNOWN` |
| RequestJson | nvarchar(max) | N | |
| ResponseJson | nvarchar(max) | ? | |
| HttpStatus / SapErrorCode | int / varchar(20) | ? | |
| ErrorMessage | nvarchar(1000) | ? | |
| SapDocEntry / SapDocNum | int | ? | |
| StartedAt / FinishedAt | datetime2(3) | N / ? | |
| VerifiedBy / VerifiedAt | varchar(50) / datetime2(3) | ? | ผู้กดตรวจผลใน SAP |

**UQ** `(DocumentId) WHERE Status = 'SUCCESS'` กันเอกสารเดียวสร้าง SO สำเร็จสองครั้ง
บันทึกแถว `SENDING` และ commit **ก่อน** เรียก SAP ถ้า worker ตายระหว่างทาง แถว `SENDING` ที่ค้างจะถูกถือเป็น `UNKNOWN`

## 9. ระบบ (BE-2, BE-9, BE-10)

### AuditLogs
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| AuditLogId | bigint IDENTITY | N | **PK** |
| LoggedAt | datetime2(3) | N | |
| Username | varchar(50) | N | เก็บเป็นข้อความ `system` สำหรับ worker |
| Action | varchar(20) | N | ค่าตาม `AuditAction` + `DOWNLOAD` และ `CANCEL` (0007) |
| DocumentId | bigint | ? | **FK** Documents เพิ่ม FK ใน migration ของ BE-4 |
| FieldName | nvarchar(200) | ? | |
| OldValue / NewValue | nvarchar(1000) | ? | ห้ามเก็บรหัสผ่านหรือ secret |
| Result | varchar(7) | N | CHECK `SUCCESS`, `FAILED`, `WARNING` |
| Remark | nvarchar(1000) | ? | |
| RequestId / IpAddress | varchar(50) / varchar(45) | ? | |

**IX** `(LoggedAt DESC)`, `(DocumentId, LoggedAt DESC)`, `(Username, LoggedAt DESC)`, `(Action, LoggedAt DESC)`
กันแก้/ลบด้วย trigger `TR_AuditLogs_Immutable` (INSTEAD OF UPDATE, DELETE → THROW 51000 และ rollback ทั้ง transaction) ใช้ได้แม้ user เป็น db_owner
Production: DB user ของแอปได้แค่ INSERT และ SELECT ในตารางนี้ (DENY UPDATE, DELETE เพิ่มจาก trigger) ดู [ARCHITECTURE.md](ARCHITECTURE.md) ข้อ 9

### SystemSettings
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| SettingKey | varchar(100) | N | **PK** เช่น `approval.approvalEnabled` |
| SettingValue | nvarchar(max) | N | JSON ค่าเดียว (scalar, array หรือ object) |
| UpdatedBy / UpdatedAt | varchar(50) / datetime2(3) | N | |

ห้ามเก็บ secret (รหัส SAP, API key อยู่ใน `.env`) ตัวตรวจ `approvalEnabled` อ่านใน transaction เดียวกับการเปลี่ยนสถานะด้วย `WITH (HOLDLOCK)` เพื่อกัน Admin สลับค่าระหว่างทาง
CHECK (migration 0004): `ISJSON(CONCAT('[', v, ']')) = 1 AND ISJSON(CONCAT('{"v":', v, '}')) = 1` รับ `20`, `true`, `"th"`, `["A"]`, `{"a":1}` และปฏิเสธ `''`, `1,2`, `abc` (ทดสอบกับ DB จริงแล้ว)
Seed: `approval.approvalEnabled = true`, `approval.approverRoles = ["APPROVER"]` (แก้ผ่านหน้าเว็บไม่ได้), ค่าอื่นตาม `mocks/settings.ts` ยกเว้น `sap.*` และ `ai.*`

### Notifications *(เพิ่ม)*
| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| NotificationId | bigint IDENTITY | N | **PK** |
| TargetUserId | bigint | ? | **FK** Users |
| TargetRole | varchar(20) | ? | ต้องมี TargetUserId หรือ TargetRole อย่างใดอย่างหนึ่ง (CHECK) |
| Type | varchar(7) | N | CHECK `INFO`, `SUCCESS`, `WARNING`, `ERROR` |
| Title / Description | nvarchar(200) / nvarchar(500) | N | |
| Link | varchar(200) | ? | path ภายในเว็บเท่านั้น |
| CreatedAt | datetime2(3) | N | |

**IX** `(TargetUserId, NotificationId DESC)`, `(TargetRole, NotificationId DESC)`

### NotificationReadState *(เพิ่ม)*
`UserId` bigint **PK, FK** Users, `LastReadNotificationId` bigint N — `read` = NotificationId <= ค่านี้

### NumberCounters *(เพิ่ม: เลขเอกสาร)*
`Prefix` varchar(10) + `Year` smallint **PK**, `LastNumber` int N — จองเลขใน transaction สั้นแยกจากการบันทึกไฟล์ เพื่อไม่ให้การอัปโหลดรอกัน ยอมให้เลขข้ามได้

### SchemaMigrations
`Version` varchar(20) **PK**, `Name` nvarchar(200) N, `Checksum` binary(32) N, `AppliedAt` datetime2(3) N

## 10. ลำดับ migration

| Phase | ตาราง |
|---|---|
| BE-2 | SchemaMigrations, NumberCounters, Users, Roles, UserRoles, SystemSettings, AuditLogs |
| BE-3 | UserSessions |
| BE-4 | Documents, DocumentFiles, ProcessingQueue |
| BE-4.1 | 0007 แก้ตารางเดิม: `CANCELLED` ใน Documents/ProcessingQueue, คอลัมน์ Cancel*, `UQ_Documents_Sha256` ใหม่, Audit `CANCEL` |
| BE-5 | DocumentExtractions, JobLogs |
| BE-7 | CustomerMappings, ItemMappings, MappingHistory, ตาราง Sap* |
| BE-8 | SalesOrderHeader, SalesOrderLines, DocumentVersions, ValidationResults |
| BE-9 | Approvals, PostingQueue |
| BE-10 | SAPPostings, Notifications, NotificationReadState |

ข้อขัดกับแผนเดิม: Mapping step ของ BE-7 ต้องเขียนลง SalesOrderHeader/Lines ซึ่งแผนให้สร้างใน BE-8 เสนอ**ย้าย migration ของ SalesOrderHeader และ SalesOrderLines มาไว้ BE-7**

## 11. ขนาดข้อมูล

ปริมาณที่ผู้ใช้ให้: ประมาณ 100 ไฟล์/วัน เก็บ 5 ปี คิดที่ 250 วันทำการต่อปี = 25,000 ไฟล์/ปี หรือ **125,000 ไฟล์** ใน 5 ปี

| ขนาดเฉลี่ยต่อไฟล์ (สมมติ) | ต่อปี | 5 ปี |
|---|---|---|
| 0.5 MB | 12.5 GB | 62.5 GB |
| 1 MB | 25 GB | 125 GB |
| 3 MB (เอกสารสแกน) | 75 GB | 375 GB |

- เป็นขนาดไฟล์ต้นฉบับอย่างเดียว ยังไม่รวม backup, log และตารางอื่น ให้วัดขนาดเฉลี่ยจริงจากไฟล์ตัวอย่างก่อนจัดเตรียม disk
- SQL Server Standard ไม่มีเพดาน 10 GB แบบ Express
- เมื่อครบ 5 ปี ลบเฉพาะแถวใน `DocumentFiles` ด้วยงานตามรอบใน BE-11 ส่วน metadata และ Audit Log เก็บต่อ ต้องยืนยันกับนโยบายเก็บเอกสารบัญชีของบริษัทก่อนเปิดใช้การลบ
