# API Contract

> สถานะ: อนุมัติแล้ว 2026-12-21 · เพิ่ม `POST /documents/:id/cancel` 2026-12-23 (BE-4.1)
> ที่มา: อ่านจาก `frontend/src/services/*.service.ts` และ `frontend/src/types/*.ts` หลัง Frontend Phase 5 (commit `4c0427e`)
> หลักการ: Backend ทำตาม path ที่ Frontend เรียกจริง ไม่ใช่ร่างใน PROJECT_CONTEXT ข้อ 9
> รหัส `Q-..` คือเรื่องที่รอตัดสินใจ รายการเต็มอยู่ใน [ARCHITECTURE.md](ARCHITECTURE.md) ข้อ 7

## 1. ข้อตกลงร่วม

| เรื่อง | ข้อกำหนด |
|---|---|
| Base URL | `/api` (Frontend ตั้งผ่าน `VITE_API_BASE_URL`) path ในเอกสารนี้ไม่ใส่ `/api` |
| Auth | `Authorization: Bearer <token>` ทุก endpoint ยกเว้น `POST /auth/login` และ `GET /health` |
| สำเร็จ | HTTP 200 (สร้างใหม่ใช้ 201) body = `ApiResponse<T>` = `{ success: true, data: T, message? }` |
| response type `void` | ตอบ `{ success: true, data: null }` |
| แบ่งหน้า | `Paginated<T>` = `{ items, total, page, pageSize }` |
| Error | `{ success: false, data: null, message, code, requestId }` โดย `message` เป็นภาษาไทยที่แสดงให้ผู้ใช้ได้ ไม่มี stack trace |
| วันเวลา | ISO 8601 UTC (`2026-12-21T08:30:00.000Z`) |
| วันที่ | `YYYY-MM-DD` ตัวกรอง `from`/`to` นับทั้งวันตามเวลา Asia/Bangkok แล้วแปลงเป็น UTC ก่อน query |
| จำนวนเงิน | JSON number (Frontend ใช้ `number`) Backend คำนวณด้วย decimal.js และปัดก่อนส่ง ราคา 4 ตำแหน่ง ยอดเงิน 2 ตำแหน่ง |
| `id` | string ที่คนอ่านได้ เช่น `DOC-2026-0001`, `SO-0001`, `JOB-0001`, `CMAP-001`, `IMAP-001`, `USR-01` ไม่ส่ง PK ภายในออกไป |
| `Customer.id`, `Item.id` | ใช้ CardCode และ ItemCode เป็น `id` ดังนั้น `customerId` ทุกที่ = CardCode |
| ค่าที่ไม่มี | ไม่ส่ง field นั้น (type ใน Frontend เป็น optional ไม่ใช่ `null`) ดูข้อยกเว้นของค่า AI ในข้อ 5 ข้อ 9 |

**HTTP status ที่ใช้**

| Status | ใช้เมื่อ |
|---|---|
| 400 | รูปแบบ request ผิด (Zod) |
| 401 | ไม่มี token, หมดอายุ, ถูกยกเลิก หรือ login ผิด |
| 403 | role ไม่มีสิทธิ์ |
| 404 | ไม่พบข้อมูล หรือไม่มีสิทธิ์เห็นข้อมูลนั้น (ไม่บอกว่ามีอยู่) |
| 409 | สถานะไม่อนุญาต, rowversion ไม่ตรง, ข้อมูลซ้ำ, ค่า approvalEnabled ไม่ตรงกับคำสั่ง |
| 413 / 415 | ไฟล์ใหญ่เกิน / ชนิดไฟล์ไม่อนุญาตหรือ signature ไม่ตรง |
| 422 | มี Validation ERROR (Submit, Confirm & Post, Approve) |
| 429 | เกิน rate limit |
| 503 | DB หรือ SAP ใช้งานไม่ได้ |

**ลำดับ route:** ประกาศ `/documents/by-hash` ก่อน `/documents/:id`, `/review/queue` ก่อน `/review/:id`, `/settings/approval-enabled` ก่อน `/settings/:section`

**Query แบบ array:** axios ส่ง `status[]=ERROR&status[]=RETRY_WAIT` ค่าเริ่มต้นของ Express 5 (`simple`) จะได้ key ชื่อ `status[]` ไม่ใช่ `status` ต้องตั้ง `app.set('query parser', 'extended')` และให้ Zod รับทั้งค่าเดียวและ array

## 2. Endpoint ที่ Frontend เรียกจริง (46 endpoint รวม `cancel` ของ BE-4.1)

ตัวย่อ role: **S** = SALES, **R** = REVIEWER, **P** = APPROVER, **A** = ADMIN
คอลัมน์ Role คือสิทธิ์ที่เสนอ โดยอิงหน้าที่เรียก endpoint นั้นจริงใน `constants/routes.ts`
S เห็นเฉพาะเอกสารที่ตัวเองอัปโหลด ใช้กับทุก endpoint ที่คืนข้อมูลเอกสารหรือ SO

### Auth

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| POST | `/auth/login` | `LoginRequest` `{ username, password, remember }` | `LoginResponse` `{ token, user }` | ไม่ต้อง login | BE-3 |
| POST | `/auth/logout` | ไม่มี | `void` | S R P A | BE-3 |

### Dashboard และ Notification

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/dashboard` | `from`, `to`, `role` (**ไม่ใช้ `role`** ใช้ role จาก session เท่านั้น) | `DashboardData` | S R P A | BE-10 |
| GET | `/notifications` | ไม่มี | `AppNotification[]` ล่าสุดไม่เกิน 30 รายการ | S R P A | BE-10 |
| POST | `/notifications/read-all` | ไม่มี | `void` | S R P A | BE-10 |

`DashboardData` ส่ง `date` เป็น `DD/MM` และ `month` เป็นข้อความพร้อมแสดง ค่า `accuracy` ยังไม่มีนิยามจริง (Q-12)

### Documents

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/documents` | `DocumentQuery`: `status[]`, `customerId`, `from`, `to`, `search`, `page`, `pageSize`, `sortField`, `sortOrder` | `Paginated<PoDocument>` ไม่ระบุ `status[]` = ไม่มีเอกสาร `CANCELLED` | S R P A | BE-4 |
| GET | `/documents/by-hash` | `sha256` (hex 64 ตัว) | `PoDocument` หรือ `null` (HTTP 200 ไม่ใช่ 404) | S R A | BE-4 |
| GET | `/documents/:id` | ไม่มี | `PoDocument` | S R P A | BE-4 |
| POST | `/documents` | multipart: `file`, `sha256` (ไม่เชื่อค่า `sha256` ให้คำนวณใหม่) | `PoDocument` สถานะ `QUEUED` | S R A | BE-4 |
| POST | `/documents/:id/retry` | ไม่มี | `PoDocument` | S R A | BE-4 |
| POST | `/documents/:id/cancel` | `{ reason }` (1–500 ตัวอักษร) | `PoDocument` สถานะ `CANCELLED` | S A | BE-4.1 |

- `by-hash`: ถ้าไฟล์ซ้ำเป็นของผู้ใช้อื่นที่ S ไม่มีสิทธิ์เห็น ส่งเฉพาะ `id` และ `status` ซึ่งเป็นสอง field ที่หน้า Upload ใช้ ห้ามมีชื่อไฟล์ ชื่อผู้อัปโหลด ชื่อลูกค้า รหัสลูกค้า หรือเลข PO (ผู้ใช้ยืนยัน 2026-12-22)
- ไฟล์ที่ซ้ำเฉพาะกับเอกสาร `REJECTED` หรือ `CANCELLED` อัปโหลดใหม่ได้แต่ต้องเตือน: `by-hash` คืนเอกสารที่ยังมีผลก่อน ถ้าไม่มีจึงคืนเอกสาร `REJECTED` หรือ `CANCELLED` ล่าสุด ให้หน้า Upload แสดงคำเตือนแล้วอัปโหลดต่อได้
- `POST /documents`: ซ้ำกับเอกสารที่ไม่ใช่ `REJECTED` หรือ `CANCELLED` ตอบ 409 `DUPLICATE_FILE` ที่ `message` มีแค่ `id` และสถานะของเอกสารเดิม (กฎเดียวกับ `by-hash` ไม่มีชื่อไฟล์ ผู้อัปโหลด หรือลูกค้า) ซ้ำเฉพาะกับ `REJECTED` หรือ `CANCELLED` ตอบ 201 พร้อมคำเตือนใน `message` และบันทึก Audit `UPLOAD` ผล `WARNING` ถ้าไม่มี `file` ตอบ 400 (โค้ด Frontend มีทางที่ส่ง JSON โดยไม่มีไฟล์ แต่หน้าเว็บไม่ได้ใช้)
- `retry`: ใช้ได้กับ `ERROR`, `RETRY_WAIT`, `NEED_MAPPING` ถ้า ERROR มาจากการส่ง SAP ให้เฉพาะ R และ A และใช้เงื่อนไขเดียวกับ `/processing/jobs/:id/retry` เอกสาร `POSTING_UNKNOWN` ตอบ 409 เสมอ
- `cancel` (BE-4.1, STATE_MACHINE #37): ไม่ลบเอกสารหรือไฟล์ เปลี่ยนสถานะเป็น `CANCELLED` ยกเลิกงานที่ค้างใน ProcessingQueue และบันทึก Audit `CANCEL` (ผู้ยกเลิก, เวลา, สถานะเดิม, เหตุผล) ใน transaction เดียว
  - S: เฉพาะเอกสารของตัวเองที่ `QUEUED` เอกสารของคนอื่นตอบ 404 (`DOCUMENT_NOT_FOUND` เหมือนไม่มีเอกสาร) สถานะอื่นตอบ 409 `CANCEL_NOT_ALLOWED`
  - A: ทุกเอกสารที่ยังไม่อนุมัติและยังไม่ส่ง SAP (`QUEUED` ถึง `PENDING_APPROVAL`, `DUPLICATE` และ `RETRY_WAIT`/`ERROR` ที่ยังไม่เคยอนุมัติ) นอกนั้นตอบ 409 `CANCEL_NOT_ALLOWED`
  - R, P: 403 ไม่มี `reason` หรือยาวเกิน 500 ตัวอักษร: 400 ยกเลิกซ้ำ: 409 `ALREADY_CANCELLED`
  - `PoDocument` มี field เพิ่ม `cancelReason`, `cancelledBy`, `cancelledAt` (ส่งเฉพาะเอกสาร `CANCELLED`) และ `DocumentStatus` มีค่าเพิ่ม `CANCELLED` (19 ค่า) `AuditAction` มีค่าเพิ่ม `CANCEL`
  - หน้า Documents ซ่อน `CANCELLED` จากรายการปกติ เลือกสถานะ `CANCELLED` ในตัวกรองจึงเห็น

### SO Review

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/review/queue` | ไม่มี | `PoDocument[]` สถานะ `PENDING_REVIEW`, `NEED_REVIEW`, `NEED_MAPPING` เก่าสุดก่อน | R A | BE-8 |
| GET | `/review/:id` | ไม่มี | `ReviewData` `{ document, salesOrder?, context }` | S R P A (อ่าน) | BE-8 |
| GET | `/review/:id/sales-order` | ไม่มี | `SalesOrder` | S R P A | BE-8 |
| PUT | `/review/:id` | `SalesOrder` | `SalesOrder` | R A | BE-8 |
| POST | `/review/:id/validate` | `SalesOrder` | `ValidationResult[]` | R A | BE-8 |
| POST | `/review/:id/submit` | `SalesOrder` | `SalesOrder` | R A | BE-8 |
| POST | `/review/:id/confirm-and-post` | `SalesOrder` | `void` | R (A: Q-14) | BE-9 |
| POST | `/review/:id/reject` | `{ reason }` | `void` | R A | BE-8 |

- `:id` คือ Document ID ไม่ใช่ Sales Order ID
- `GET /review/:id` ต้องเปิดให้ทุก role เพราะ Approval Center (P) และ Sales Order History (ทุก role) เรียก endpoint นี้
- Body เป็น `SalesOrder` ทั้งก้อน รับเฉพาะ `header`, `lines`, `priceMode`, `headerLowConfidence`, `rowVersion` ค่าอื่น (`status`, `approvedBy`, `originalDocumentTotal`, ยอดรวม, `LineTotal`, `sapDocEntry` ฯลฯ) ไม่ใช้ ให้อ่านจาก DB หรือคำนวณใหม่
- `submit` และ `confirm-and-post` ทำ save, validate และเปลี่ยนสถานะใน transaction เดียว
- `submit` ใช้ได้เมื่อ `approvalEnabled = true` และ `confirm-and-post` เมื่อ `false` ไม่ตรงตอบ 409
- `validate` บันทึกผลลง `ValidationResults` แต่ไม่บันทึก SO

### Approval

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/approvals/pending` | ไม่มี | `ApprovalListItem[]` (`PoDocument` + `validation: { errors, warnings }`) | P | BE-9 |
| POST | `/approvals/:id` | `ApprovalActionRequest` `{ documentId, action, reason? }` | `void` | P | BE-9 |

- `:id` ต้องตรงกับ `documentId` ใน body ไม่ตรงตอบ 400
- `REJECT` และ `RETURN` ต้องมี `reason`
- A เรียกไม่ได้ (403) และผู้ส่งขออนุมัติทำรายการกับเอกสารของตัวเองไม่ได้ (403)

### Master Data และ Mapping

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/customers` | `search` | `Customer[]` | S R P A | BE-7 |
| GET | `/items` | `search` | `Item[]` | R A | BE-7 |
| GET | `/customer-mappings` | ไม่มี | `CustomerMapping[]` | R A | BE-7 |
| POST | `/customer-mappings` | `CustomerMappingRequest` | `MappingChangeResult` `{ completedDocuments: string[] }` | R A | BE-7 |
| PUT | `/customer-mappings/:id` | `CustomerMappingRequest` | `MappingChangeResult` | R A | BE-7 |
| PUT | `/customer-mappings/:id/status` | `{ active }` | `MappingChangeResult` | R A | BE-7 |
| GET | `/customer-mappings/:id/history` | ไม่มี | `MappingHistory[]` | R A | BE-7 |
| GET | `/item-mappings` | `customerId` | `ItemMapping[]` | R A | BE-7 |
| POST | `/item-mappings` | `ItemMappingRequest` (`conversionFactor` > 0) | `MappingChangeResult` | R A | BE-7 |
| PUT | `/item-mappings/:id` | `ItemMappingRequest` | `MappingChangeResult` | R A | BE-7 |
| PUT | `/item-mappings/:id/status` | `{ active }` | `MappingChangeResult` | R A | BE-7 |
| GET | `/item-mappings/:id/history` | ไม่มี | `MappingHistory[]` | R A | BE-7 |

- `/customers` ต้องเปิดให้ S และ P เพราะหน้า Documents ใช้เป็นตัวกรอง
- การบันทึก mapping จับคู่เอกสารที่ค้าง `NEED_MAPPING` ใหม่ทันที แล้วคืนรายการที่ไปต่อได้ใน `completedDocuments`

### Sales Order History

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/sales-orders` | ไม่มี | `SalesOrder[]` เฉพาะ `POSTED` ล่าสุดก่อน | S R P A | BE-10 |
| GET | `/sales-orders/:id` | ไม่มี (`:id` = `SO-0001`) | `SalesOrder` | S R P A | BE-10 |

### Processing Monitor

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/processing/jobs` | `documentId`, `jobType` (มีเฉพาะที่เรียกจาก SO History) | `ProcessingJobRow[]` | A ทั้งหมด (หน้า Processing Monitor), S R P เฉพาะเมื่อระบุ `documentId` ของเอกสารที่เห็นได้ | BE-5 (posting: BE-10) |
| POST | `/processing/jobs/:id/retry` | ไม่มี | `void` | A | BE-5 |
| POST | `/processing/jobs/:id/verify` | `{ foundInSap }` | `void` | A | BE-10 |

- **สิทธิ์ (ผู้ใช้ตัดสิน 2026-12-24):** หน้า Processing Monitor ทั้งดูทุกงาน, Retry และ Verify เป็นของ Admin เท่านั้น (permission `processing.view`) Reviewer แก้เอกสารที่ล้มเหลวด้วยปุ่ม Retry ในหน้า Documents (`POST /documents/:id/retry` สิทธิ์เดิม S R A)
- รายการรวมงานจากสองตาราง `ProcessingQueue` (`JOB-xxxx`) และ `PostingQueue` (`PST-xxxx`) ใช้ prefix แยกว่า retry งานไหน
- `maxRetry` อ่านจาก Settings ปัจจุบัน `retryBlockedReason` คำนวณที่ Backend ไม่ส่ง `nextAt`
- `status` มี 7 ค่า: `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `RETRY_WAIT`, `POSTING_UNKNOWN`, `CANCELLED` (OC-10 2026-12-24) `CANCELLED` = งานของเอกสารที่ถูกยกเลิก ส่งตรง ๆ ไม่แปลงเป็น `FAILED` อีกแล้ว `errorMessage` เป็นเหตุผล และ `retryBlockedReason` = "เอกสารถูกยกเลิกแล้ว Retry ไม่ได้" หน้า Monitor แสดงป้าย "ยกเลิกแล้ว" ไม่อยู่ในแท็บ Failed Jobs (นับเฉพาะ `FAILED`, `POSTING_UNKNOWN`, `RETRY_WAIT`) และไม่นับในตัวเลขของแท็บ Document Queue โหมด mock ทำแบบเดียวกัน
- `verify`: Backend ต้องค้น SAP เอง ใช้ `foundInSap` เป็นคำยืนยันของผู้ใช้เท่านั้น ถ้าไม่ตรงกับผลที่ค้นได้ตอบ 409

### Administration

| Method | Path | Query / Body | Response `data` | Role | Phase |
|---|---|---|---|---|---|
| GET | `/audit-logs` | `AuditQuery`: `action`, `username`, `documentId`, `result`, `from`, `to`, `search`, `page`, `pageSize` | `Paginated<AuditLog>` | P A ทั้งหมด, S R เฉพาะเมื่อระบุ `documentId` ที่มีสิทธิ์ (Q-4) | BE-9 |
| GET | `/settings` | ไม่มี | `AppSettings` | S R P A (ตัดข้อมูลตาม role) | BE-9 |
| PUT | `/settings/approval-enabled` | `{ enabled, reason }` | `void` | A | BE-9 |
| PUT | `/settings/:section` | field ของ section นั้น | `void` | A | BE-9 |
| GET | `/users` | ไม่มี | `User[]` | A | BE-3 |
| POST | `/users` | `UserRequest` `{ username, fullName, email, department, role }` | `void` | A | BE-3 |
| PUT | `/users/:id` | `UserRequest` (ไม่ให้เปลี่ยน `username`) | `void` | A | BE-3 |
| PUT | `/users/:id/status` | `{ active }` | `void` | A | BE-3 |

- `GET /settings` ถูกเรียกจากทุกหน้าผ่าน Header จึงต้องเปิดทุก role ผู้ที่ไม่ใช่ A ได้โครงครบแต่ `sap` ทุกค่าเป็น `""` และ `ai` มีเฉพาะ `confidenceThreshold`
- `:section` = `general`, `sap`, `ai`, `document`, `approval`, `retry`, `notification` รับเฉพาะ field ใน `EDITABLE_SETTINGS` ห้ามรับ `approvalEnabled` และ `approverRoles` ผ่านทางนี้ (สิทธิ์อนุมัติตายตัวที่ APPROVER) ส่วน `sap` และ `ai` ดู Q-5
- กฎผู้ใช้: เปลี่ยน role หรือปิดบัญชีตัวเองไม่ได้ และต้องเหลือ Admin ที่ใช้งานได้อย่างน้อย 1 คน

**service ที่มีแต่ยังไม่มีหน้าไหนเรียก:** `GET /documents/:id`, `GET /review/:id/sales-order`, `GET /sales-orders/:id` ทำตามได้แต่ไม่เร่ง

## 3. Endpoint ที่ Frontend ยังขาด แต่ Backend ต้องมี

| Method | Path | เหตุผล | Response | Role | Phase |
|---|---|---|---|---|---|
| GET | `/documents/:id/file` | หน้าเว็บใช้ `sampleFileUrl` ของ mock จึงเปิดไฟล์จริงไม่ได้ | binary + `Content-Type`, `Content-Disposition`, `X-Content-Type-Options: nosniff` (`?download=1` = attachment) ถ้าเนื้อไฟล์ถูกลบออกจากระบบแล้ว ตอบ 410 `FILE_DELETED` "ไฟล์ถูกลบออกจากระบบแล้ว" | S R P A | BE-4 |
| GET | `/health` | ตรวจ API และ DB | `{ status, db }` | ไม่ต้อง login | BE-2 |
| GET | `/auth/me` | ตรวจว่า session ยังใช้ได้และ role ล่าสุด เมื่อเปิดเว็บใหม่ | `AuthUser` | S R P A | BE-3 |
| POST | `/auth/change-password` | ผู้ใช้ใหม่ต้องเปลี่ยนรหัสผ่านชั่วคราว | `void` | S R P A | BE-3 |
| POST | `/users/:id/reset-password` | `UserRequest` ไม่มีรหัสผ่าน **ถ้าไม่มี endpoint นี้ ผู้ใช้ที่เพิ่มใหม่จะ login ไม่ได้** | `{ temporaryPassword }` แสดงครั้งเดียว ไม่ลง log | A | BE-3 |
| GET | `/master-data/warehouses` | ค่าตายตัวใน `constants/sap.ts` | `{ code, name }[]` | R P A | BE-7 |
| GET | `/master-data/vat-groups` | เหมือนกัน | `{ code, name, rate }[]` | R P A | BE-7 |
| GET | `/master-data/payment-terms` | เหมือนกัน | `{ code, name }[]` | R P A | BE-7 |
| GET | `/master-data/uoms`, `/branches`, `/currencies` | เหมือนกัน (Branch เป็นช่องพิมพ์เอง) | `{ code, name }[]` | R P A | BE-7 |
| POST | `/review/:id/reopen` | เอกสารที่ SAP ปฏิเสธเพราะข้อมูลผิดค้างที่ `ERROR` แก้ไขไม่ได้ และเอกสารที่ถูกตัดสินว่า `DUPLICATE` ผิดไม่มีทางกลับ | `void` body `{ reason }` | R A | BE-10 |
| GET | `/documents/:id/status` | ทางเลือกสำหรับ polling แบบเบา ถ้าใช้ `GET /documents/:id` พอแล้วไม่ต้องทำ | `{ status, updatedAt }` | S R P A | ไม่บังคับ |

## 4. เทียบกับ PROJECT_CONTEXT ข้อ 9

| ส่วน | PROJECT_CONTEXT ข้อ 9 | Frontend จริง | ข้อสรุปที่เสนอ |
|---|---|---|---|
| Auth | มี `refresh`, `me` | ไม่มี | เพิ่ม `me` ไม่ทำ `refresh` เพราะ session ใน DB ต่ออายุเองเมื่อใช้งาน |
| Dashboard | `GET /dashboard/summary` | `GET /dashboard` | ตาม Frontend |
| Upload | `POST /documents/upload` | `POST /documents` | ตาม Frontend |
| ประมวลผลใหม่ | `POST /documents/:id/process` | `POST /documents/:id/retry` | ตาม Frontend การประมวลผลครั้งแรกเริ่มเองจาก queue |
| ไฟล์ | `GET /documents/:id/file` | ไม่มี | เพิ่ม (ข้อ 3) |
| สถานะ | `GET /documents/:id/status` | ไม่มี | ไม่บังคับ |
| Review path | `/reviews/:id` | `/review/:id` | ตาม Frontend |
| บันทึก Draft | `PATCH` | `PUT` ส่งทั้งก้อน | ตาม Frontend พร้อม whitelist field |
| Review เพิ่มเติม | ไม่มี | `queue`, `sales-order`, `confirm-and-post`, `reject` | ตาม Frontend |
| รายการอนุมัติ | `GET /approvals` | `GET /approvals/pending` | ตาม Frontend |
| ผลอนุมัติ | `POST /approvals/:id/approve`, `/reject`, `/return` | `POST /approvals/:id` (`action` ใน body) | ตาม Frontend |
| Master Data | `/master-data/customers`, `/items` | `/customers`, `/items` | ตาม Frontend |
| Master Data อื่น | `/master-data/warehouses`, `vat-groups`, `payment-terms`, `price-lists` | ไม่มี ใช้ค่าตายตัว | เพิ่ม ยกเว้น `price-lists` รอ BUSINESS_RULES |
| Mapping | `GET/POST /mappings/customers`, `/items` | `/customer-mappings`, `/item-mappings` + `PUT`, `/status`, `/history` | ตาม Frontend |
| Jobs | `GET /jobs`, `POST /jobs/:id/retry` | `/processing/jobs`, `/retry`, `/verify` | ตาม Frontend |
| Users | `GET/POST /users` | เพิ่ม `PUT /users/:id`, `/status` | ตาม Frontend |
| Settings | `PATCH /settings` | `PUT /settings/:section`, `PUT /settings/approval-enabled` | ตาม Frontend |
| Notification | ไม่มี | `GET /notifications`, `POST /notifications/read-all` | ตาม Frontend |
| ตรงกัน | `POST /auth/login`, `/auth/logout`, `GET /documents`, `/documents/:id`, `/sales-orders`, `/sales-orders/:id`, `/audit-logs`, `/settings`, `POST /review.../validate`, `/submit` (ต่างแค่ `reviews`) | | |

## 5. จุดใน Frontend ที่ต้องแก้ก่อนใช้ API จริง

ยังไม่ได้แก้ใน BE-1 ให้แก้ใน phase ที่ระบุ
BE-4 แก้แล้ว: #5 (โหลดไฟล์เป็น Blob ผ่าน `DocumentFileViewer`, ชื่อไฟล์ดาวน์โหลด), #16 (timeout อัปโหลด 120 วินาที ส่วนความคืบหน้ายังเป็นค่าจำลอง), #19 (ไฟล์ซ้ำกับ `REJECTED` เตือนแล้วอัปโหลดได้), #4 เฉพาะหน้า Upload และ Documents
#6 หน้า Documents ยังแบ่งหน้าในเบราว์เซอร์ Backend ใช้ค่าเริ่มต้น `pageSize` 1000 สูงสุด 5000 ไปก่อน

| # | จุด | ผลถ้าไม่แก้ | Phase |
|---|---|---|---|
| 1 | `VITE_USE_MOCK_DATA` เป็นสวิตช์เดียวทั้งเว็บ (`services/config.ts`) สลับทีละ module ไม่ได้ | ปิด mock ใน BE-3 แล้ว Dashboard, Header และ Upload จะเรียก endpoint ที่ยังไม่มี ดูทางแก้ที่ [ARCHITECTURE.md](ARCHITECTURE.md) ข้อ 5 | BE-3 |
| 2 | `http.ts` ไม่มี response interceptor | ผู้ใช้เห็น "Request failed with status code 409" แทนข้อความไทยจาก Backend | BE-3 |
| 3 | ไม่จัดการ 401 | session หมดอายุแล้วหน้าเว็บค้างโดยไม่กลับไปหน้า Login | BE-3 |
| 4 | หน้าจอรีเฟรชข้อมูลผ่าน `mockStore.subscribe` เท่านั้น ไม่มี `invalidateQueries` หลังบันทึก และไม่มี `refetchInterval` | บันทึก, retry หรือเพิ่มผู้ใช้แล้วรายการไม่เปลี่ยน สถานะงานเบื้องหลังไม่ขยับเอง | ทุก phase ที่เชื่อมหน้า |
| 5 | `documentService.fileUrl` ใช้ `sampleFileUrl` และ `DocumentViewer` ตั้งนามสกุลไฟล์ดาวน์โหลดจาก URL | เปิดไฟล์ไม่ได้ และเมื่อใช้ `blob:` URL ชื่อไฟล์ดาวน์โหลดจะผิด | BE-4 |
| 6 | Documents และ Audit Log ไม่ส่ง `page` แล้วแบ่งหน้าเองในเบราว์เซอร์ (Audit ส่ง `pageSize=100000`) | ถ้า Backend ใช้ค่าเริ่มต้น 10 รายการจะหายเงียบ ๆ ระหว่างนี้ให้ค่าเริ่มต้น = 1000 และสูงสุด 5000 แล้วเปลี่ยนหน้าเว็บเป็นแบ่งหน้าฝั่ง Server | BE-4, BE-9 |
| 7 | คลัง, VAT, Payment Terms, UoM อยู่ใน `constants/sap.ts` และ `so-validation.ts` ใช้ตรวจแบบ live | รหัสคลังหรือ VAT จริงของ SAP ที่ไม่อยู่ในรายการจะขึ้น ERROR ในเบราว์เซอร์ และ**กด Submit ไม่ได้** แม้ Backend ผ่าน | BE-7, BE-8 |
| 8 | `SoReviewPage` อ่าน Default Warehouse / VAT Group และ `DashboardPage` อ่าน `confidenceThreshold` จาก `mockStore` ตรง ๆ | ใช้ค่าจำลองแม้ปิด mock แล้ว | BE-8, BE-10 |
| 9 | `originalDocumentTotal`, `Quantity`, `UnitPrice` เป็น `number` ห้ามว่าง แต่ AI อาจอ่านได้ `null` | หน้า Review พังเมื่อยอดรวมว่าง (`toLocaleString` ของ `null`) ให้เปลี่ยน type ของยอดรวมเป็น `number \| null` ส่วน `Quantity`/`UnitPrice` ที่ว่างส่ง `0` พร้อม `lowConfidenceFields` ซึ่งขึ้น ERROR ให้แก้ | BE-8 |
| 10 | แก้ Original Document Total ไม่ได้ | ถ้า AI อ่านยอดรวมผิด เอกสารติด ERROR ถาวร ทางเดียวคือ Reject (BUSINESS_RULES ข้อ 2.4) | BE-8 |
| 11 | `SalesOrder` ไม่มี `rowVersion` | ทำ optimistic locking ไม่ได้ ให้ Backend ส่ง `rowVersion` เพิ่ม หน้าเว็บส่ง SO กลับทั้งก้อนอยู่แล้วจึงติดกลับมาเอง แก้เฉพาะ type และข้อความเมื่อได้ 409 | BE-8 |
| 12 | `ApprovalActionRequest` ไม่มี version | ผู้อนุมัติที่เปิดหน้าค้างอาจอนุมัติข้อมูลรอบใหม่ที่ยังไม่เห็น ให้เพิ่ม `approvalVersion` | BE-9 |
| 13 | `ReviewData.context` ต้องการเอกสาร, SO, ลูกค้า และสินค้าทั้งหมดของระบบ | ช้ามากและเปิดเผยข้อมูลเกินสิทธิ์ ให้ Backend ส่งเฉพาะเอกสารนี้, SO ที่ CardCode + PO ตรงกัน, สินค้าในบรรทัด แล้วเปลี่ยนช่องเลือกสินค้าเป็นค้นหาผ่าน `GET /items?search=` | BE-8 |
| 14 | `GET /sales-orders`, `/processing/jobs`, `/customers`, `/items` ไม่แบ่งหน้า | ข้อมูลโตแล้วช้า ระยะแรกจำกัดที่ 1000 รายการล่าสุด | BE-7, BE-10 |
| 15 | `AuditAction` มี 17 ค่า แต่ BACKEND_PHASES ใช้ชื่ออื่น เช่น `DOCUMENT_UPLOADED`, `USER_CREATED`, `LOGIN_FAILED` | หน้า Audit Log แสดงชื่อไม่ได้ ให้ใช้ค่าของ Frontend (`UPLOAD`, `USER`, `LOGIN` + `result=FAILED`) และเพิ่มใหม่ค่าเดียวคือ `DOWNLOAD` | BE-3, BE-4 |
| 16 | หน้า Upload ส่งทุกไฟล์พร้อมกัน แถบความคืบหน้าเป็นค่าจำลอง และ timeout 30 วินาที | ไฟล์ใหญ่บนเครือข่ายช้าอาจหมดเวลาทั้งที่ Backend บันทึกสำเร็จ และใช้ RAM ฝั่ง Server มาก | BE-4 |
| 17 | หน้า Login ยังแสดงบัญชีและรหัสผ่านจำลองจาก `mocks/users.ts` | ต้องไม่ติดไปกับ build ที่ใช้ API จริง | BE-3 |
| 18 | หน้า Approval, เมนู และ Pending Tasks เปิดให้ Admin (`constants/routes.ts`) และหน้า Settings เลือก `approverRoles` ได้ | Admin เห็นปุ่ม Approve แต่กดแล้วได้ 403 ให้เอา Admin ออกจากหน้า Approval และเอาช่อง Approver Roles ออก (สวิตช์เปิด/ปิด Approval ยังอยู่ที่ Settings) | BE-9 |
| 19 | `FileUploader` บล็อกทุกไฟล์ที่ `by-hash` พบ | อัปโหลดไฟล์ที่เคยถูก Reject ไม่ได้ ให้เตือนและอัปโหลดต่อได้เมื่อสถานะเป็น `REJECTED` | BE-4 |
