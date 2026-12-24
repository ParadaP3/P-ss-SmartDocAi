# Document State Machine

> สถานะ: อนุมัติแล้ว 2026-12-21 · เพิ่ม #37 ยกเลิกเอกสาร (`CANCELLED`) 2026-12-23 ใน BE-4.1
> โค้ดจะอยู่ไฟล์เดียวที่ `backend/src/domain/documentStatus.ts` (BE-5) ทุก service ต้องเรียกผ่านไฟล์นี้
> รหัส `Q-..` ดู [ARCHITECTURE.md](ARCHITECTURE.md) ข้อ 7

## 1. ภาพรวม

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> QUEUED
  QUEUED --> PROCESSING
  PROCESSING --> EXTRACTED
  EXTRACTED --> MAPPED
  EXTRACTED --> NEED_MAPPING
  NEED_MAPPING --> PENDING_REVIEW
  MAPPED --> VALIDATED
  MAPPED --> NEED_REVIEW
  VALIDATED --> PENDING_REVIEW
  NEED_REVIEW --> PENDING_REVIEW
  PENDING_REVIEW --> PENDING_APPROVAL : approval เปิด
  PENDING_REVIEW --> APPROVED : AUTO (approval ปิด)
  PENDING_APPROVAL --> APPROVED
  PENDING_APPROVAL --> NEED_REVIEW : ส่งกลับ
  PENDING_APPROVAL --> REJECTED
  APPROVED --> POSTING
  POSTING --> COMPLETED
  POSTING --> POSTING_UNKNOWN
  POSTING --> RETRY_WAIT
  POSTING --> ERROR
  POSTING_UNKNOWN --> COMPLETED
  POSTING_UNKNOWN --> ERROR
  QUEUED --> CANCELLED : ยกเลิก (#37 จากทุกสถานะก่อนอนุมัติ)
  COMPLETED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

แผนภาพแสดงเส้นทางหลัก ตารางข้อ 3 เป็นรายการที่ครบและใช้อ้างอิง

## 2. กฎทั่วไป

1. การเปลี่ยนที่ไม่อยู่ในตารางข้อ 3 ต้องถูกปฏิเสธ (API ตอบ 409)
2. เปลี่ยนด้วย `UPDATE Documents SET Status=@to WHERE DocumentId=@id AND Status=@from` ถ้าไม่มีผล 1 แถว แปลว่ามีคนเปลี่ยนก่อนแล้ว ให้ rollback
3. เปลี่ยนสถานะ, แถวใน queue, Approvals และ AuditLogs อยู่ใน transaction เดียวกัน
4. ไม่เรียก AI หรือ SAP ระหว่างเปิด transaction
5. ผู้กระทำ: **Worker** = Processing Worker, **Posting** = Posting Worker, **R/P/A/S** = role ของผู้ใช้
6. สถานะที่ผู้ใช้แก้ SO ได้: `NEED_MAPPING`, `PENDING_REVIEW`, `NEED_REVIEW` เท่านั้น
   Frontend ยอมให้แก้ `EXTRACTED`, `MAPPED`, `VALIDATED` ด้วย แต่ช่วงนั้น worker กำลังทำงานอยู่ Backend จึงตอบ 409 (หน้า Review Queue ไม่แสดงสามสถานะนี้อยู่แล้ว)

## 3. ตาราง transition

### ประมวลผลเอกสาร

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 1 | (ใหม่) | NEW → QUEUED | S R A อัปโหลด | ผ่านการตรวจไฟล์และ SHA256 ไม่ซ้ำกับเอกสารที่ไม่ใช่ `REJECTED` (ซ้ำเฉพาะกับ `REJECTED` ให้เตือนแล้วรับได้) บันทึก Documents, DocumentFiles, ProcessingQueue ใน transaction เดียว หลัง commit จะเห็นเป็น `QUEUED` |
| 2 | QUEUED | PROCESSING | Worker | lock งานได้สำเร็จ |
| 3 | PROCESSING | EXTRACTED | Worker | ได้ผล AI และบันทึก DocumentExtractions แล้ว |
| 4 | PROCESSING | NEED_REVIEW | Worker | ผล AI ไม่ผ่าน schema แต่สร้าง SO ว่างหรือบางส่วนให้คนกรอกต่อได้ |
| 5 | EXTRACTED | MAPPED | Worker | มี CardCode และทุกบรรทัดมี ItemCode |
| 6 | EXTRACTED | NEED_MAPPING | Worker | จับคู่ไม่ครบ |
| 7 | MAPPED | VALIDATED | Worker | ตรวจแล้วไม่มี ERROR (มี WARNING ได้) |
| 8 | MAPPED | NEED_REVIEW | Worker | ตรวจแล้วมี ERROR |
| 9 | MAPPED | DUPLICATE | Worker | CardCode + NumAtCard ตรงกับเอกสารที่ยังมีผลอยู่ ตามกฎใน BUSINESS_RULES ข้อ 1 และ NumAtCard ไม่อยู่ใน field ที่ AI ไม่มั่นใจ ถ้า AI ไม่มั่นใจให้ใช้ #8 |
| 10 | VALIDATED | PENDING_REVIEW | Worker | ทำต่อทันทีหลัง #7 |
| 11 | PROCESSING, EXTRACTED, MAPPED | RETRY_WAIT | Worker | error ชั่วคราว และยังไม่ครบ `maxRetryCount` ตั้ง NextRunAt แบบ exponential backoff |
| 12 | PROCESSING, EXTRACTED, MAPPED | ERROR | Worker | error ถาวร หรือ retry ครบแล้ว |
| 13 | PROCESSING, EXTRACTED, MAPPED | QUEUED | Worker (กู้คืน) | `LockedUntil` หมดอายุเพราะ worker ตาย ถ้ามีผล AI ที่ใช้ได้แล้วไม่เรียก AI ซ้ำ |

### จับคู่และตรวจสอบโดยผู้ใช้

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 14 | NEED_MAPPING | PENDING_REVIEW | ระบบ หลัง R A บันทึก mapping หรือ Save Draft | CardCode และ ItemCode ครบทุกบรรทัด |
| 15 | NEED_MAPPING | QUEUED | S R A กด Retry | งานใหม่เริ่มที่ขั้น mapping ไม่เรียก AI ซ้ำ |
| 16 | NEED_REVIEW | PENDING_REVIEW | R A ตอน Submit หรือ Confirm & Post | validation ฝั่ง Server ไม่มี ERROR ทำต่อด้วย #18 หรือ #19 ใน transaction เดียวกัน |
| 17 | NEED_MAPPING, PENDING_REVIEW, NEED_REVIEW | REJECTED | R A | มีเหตุผล SO เป็น `CANCELLED` |

Save Draft และ Validate ไม่เปลี่ยนสถานะ ยกเว้น #14
เอกสารที่อยู่ `NEED_MAPPING` แล้วผู้ใช้เลือกรหัสครบและกด Submit ทันที จะผ่าน #14 → #18 ใน transaction เดียว จึงไม่มีการข้ามขั้น

### ยกเลิกเอกสาร (BE-4.1)

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 37 | QUEUED | CANCELLED | S (เอกสารของตัวเองเท่านั้น) | มีเหตุผล (1–500 ตัวอักษร) เอกสารของคนอื่นตอบ 404 สถานะอื่นตอบ 409 `CANCEL_NOT_ALLOWED` |
| 37 | QUEUED, PROCESSING, EXTRACTED, MAPPED, VALIDATED, NEED_MAPPING, PENDING_REVIEW, NEED_REVIEW, PENDING_APPROVAL, DUPLICATE, RETRY_WAIT, ERROR | CANCELLED | A | มีเหตุผล และยังไม่เคยอนุมัติ (`Documents.ApprovedAt IS NULL`) จึงไม่รวม ERROR หรือ RETRY_WAIT ของงานส่ง SAP |

- R และ P ยกเลิกไม่ได้ (403 ที่ route ผ่าน permission `documents.cancel`)
- ห้ามยกเลิก: `NEW` (เห็นไม่ได้ เปลี่ยนเป็น QUEUED ใน transaction เดียวกับการอัปโหลด), `APPROVED`, `POSTING`, `POSTING_UNKNOWN`, `COMPLETED`, `REJECTED`, `CANCELLED` (ยกเลิกซ้ำได้ 409 `ALREADY_CANCELLED`)
- ไม่ลบแถว Documents หรือ DocumentFiles ยังเปิดดูและดาวน์โหลดไฟล์ได้ตามสิทธิ์เดิม
- transaction เดียว: lock เอกสาร (`UPDLOCK`) → `Documents` เป็น `CANCELLED` พร้อม `CancelReason`, `CancelledBy`, `CancelledAt` → งาน `QUEUED`, `RUNNING`, `RETRY_WAIT` ใน ProcessingQueue เป็น `CANCELLED` และปล่อย lock → Audit `CANCEL` (OldValue = สถานะเดิม, Remark = เหตุผล)
- Worker หยิบเฉพาะงาน `QUEUED`/`RETRY_WAIT` ที่เอกสารไม่ใช่ `CANCELLED` (`listPickableJobs`) worker ที่ทำงาน RUNNING อยู่ตอนถูกยกเลิกจะเปลี่ยนสถานะเอกสารต่อไม่ได้เพราะ `WHERE Status = @from` ไม่ตรง BE-5 (ทำแล้ว): ก่อนบันทึกผล worker lock เอกสารและงาน ตรวจว่าเอกสารไม่ CANCELLED และงานยัง `RUNNING` ของ worker ตัวเอง ใน transaction เดียวกับการเขียนผล ถ้าถูกยกเลิกจะทิ้งผลทั้งหมด (`tests/db/worker.db.test.ts`)
- ไฟล์ของเอกสาร `CANCELLED` อัปโหลดซ้ำได้พร้อมคำเตือน เหมือน `REJECTED`
- ผู้ใช้ตัดสิน 2026-12-23: Admin ยกเลิก `PENDING_APPROVAL` ได้ ให้คงไว้
- **ต้องทำต่อ:** BE-8 ตั้ง SO เป็น `CANCELLED` ใน transaction เดียวกัน, **BE-9 ต้องยกเลิกคำขออนุมัติไปด้วย**: ยกเลิก `PENDING_APPROVAL` แล้วตั้ง Approvals รอบนั้นเป็น `CANCELLED` ใน transaction เดียวกัน และตรวจว่าไม่มี PostingQueue

### อนุมัติ

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 18 | PENDING_REVIEW | PENDING_APPROVAL | R A กด Submit | `approvalEnabled = true`, rowVersion ตรง, ไม่มี ERROR, PO ไม่ซ้ำ สร้าง Approvals (`PENDING`) พร้อม snapshot |
| 19 | **PENDING_REVIEW** | **APPROVED** | **AUTO** โดย R (A: Q-14) กด Confirm & Post | **ดูข้อ 4** |
| 20 | PENDING_APPROVAL | APPROVED | P | ดูข้อ 5 สร้าง PostingQueue ใน transaction เดียวกัน |
| 21 | PENDING_APPROVAL | NEED_REVIEW | P กด Return | มีเหตุผล Approvals = `RETURNED`, SO = `DRAFT` ต้องขออนุมัติรอบใหม่ |
| 22 | PENDING_APPROVAL | REJECTED | P กด Reject | มีเหตุผล Approvals = `REJECTED`, SO = `CANCELLED` |

### ส่ง SAP

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 23 | APPROVED | POSTING | Posting | lock งานได้ และ Approvals ของเอกสารยังเป็น `APPROVED` |
| 24 | POSTING | COMPLETED | Posting | SAP ตอบสำเร็จพร้อม DocEntry/DocNum หรือค้นพบว่ามี SO นี้อยู่แล้วก่อนส่ง SO = `POSTED` |
| 25 | POSTING | NEED_REVIEW | Posting | Final Validation ก่อนส่งไม่ผ่าน (ยังไม่ได้เรียก SAP) Approvals = `REVOKED`, PostingQueue = `CANCELLED`, SO = `DRAFT` |
| 26 | POSTING | RETRY_WAIT | Posting | รู้แน่ว่า SAP **ไม่ได้สร้าง** SO เช่น ต่อไม่ติด, login ไม่ผ่าน, ถูกปฏิเสธก่อนสร้าง และเป็น error ชั่วคราว |
| 27 | POSTING | ERROR | Posting | SAP ตอบปฏิเสธเพราะข้อมูล หรือ retry ครบแล้ว SO = `FAILED` |
| 28 | POSTING | POSTING_UNKNOWN | Posting | ส่ง request ไปแล้วแต่ไม่ได้คำตอบที่ชัด: timeout, connection หลุด, 502/504 หรือ worker ตายขณะมีแถว `SENDING` ค้าง |
| 29 | POSTING | APPROVED | Posting (กู้คืน) | worker ตาย **ก่อน** สร้างแถว `SENDING` |
| 30 | POSTING_UNKNOWN | COMPLETED | A (R: Q-4) กดตรวจสอบ | Backend ค้นใน SAP แล้ว**พบ** บันทึก DocEntry/DocNum |
| 31 | POSTING_UNKNOWN | ERROR | A (R: Q-4) กดตรวจสอบ | Backend ค้นใน SAP แล้ว**ไม่พบ** จึง Retry ได้ตาม #34 |

`POSTING_UNKNOWN` ไม่มีทางไป `RETRY_WAIT`, `QUEUED` หรือ `POSTING` โดยตรง และไม่มี retry อัตโนมัติ

### Retry และแก้กลับ

| # | From | To | ใคร/อะไร | เงื่อนไข |
|---|---|---|---|---|
| 32 | RETRY_WAIT | PROCESSING หรือ POSTING | Worker / Posting | ถึง `NextRunAt` ชนิดของงานที่ค้างเป็นตัวกำหนดปลายทาง ถ้าเป็น POSTING การอนุมัติต้องยังมีผล |
| 33 | ERROR (ประมวลผล) | QUEUED | S R A กด Retry | งานล่าสุดเป็น `FAILED` และ retry ยังไม่ครบ |
| 34 | ERROR (ส่ง SAP) | APPROVED | R A กด Retry | งานล่าสุดเป็น `FAILED`, retry ยังไม่ครบ, การอนุมัติยังมีผล ใช้ PostingQueue และ IntegrationId เดิม |
| 35 | ERROR (ส่ง SAP) | NEED_REVIEW | R A `POST /review/:id/reopen` | **เสนอเพิ่ม** ใช้เมื่อ SAP ปฏิเสธเพราะข้อมูลผิด Approvals = `REVOKED` ต้องไม่มี SAPPostings ที่ `SUCCESS`, `UNKNOWN`, `SENDING` |
| 36 | DUPLICATE | NEED_REVIEW | R A `POST /review/:id/reopen` | **เสนอเพิ่ม** ใช้เมื่อระบบตัดสินว่าซ้ำผิด มีเหตุผล |

ปุ่ม Retry ขณะ `RETRY_WAIT` = ตั้ง `NextRunAt` เป็นตอนนี้ ไม่เปลี่ยนสถานะทันที
**สถานะสุดท้าย:** `COMPLETED`, `REJECTED`, `CANCELLED` และ `DUPLICATE` (ถ้าไม่อนุมัติ #36)

## 4. กรณีปิด Approval (#19)

`POST /review/:id/confirm-and-post` ทำใน transaction เดียวตามลำดับ:

1. อ่าน `approval.approvalEnabled` จาก `SystemSettings` ด้วย `HOLDLOCK` ถ้าเป็น `true` ตอบ 409 ไม่ใช้ค่าที่ Frontend ส่งมาหรือค่าใน cache
2. ผู้กดเป็น R (A: Q-14) เอกสารอยู่ใน `PENDING_REVIEW`, `NEED_REVIEW` หรือ `NEED_MAPPING` และ rowVersion ตรง
3. บันทึก SO และ DocumentVersions
4. **Validation ฝั่ง Server** ถ้ามี ERROR ตอบ 422 ยกเลิกทั้งหมด ส่วน WARNING เป็นไปตาม BUSINESS_RULES ข้อ 5
5. ถ้ายังไม่ใช่ `PENDING_REVIEW` เปลี่ยนตาม #14 หรือ #16 ก่อน
6. ตรวจ PO ซ้ำอีกครั้งภายใต้ lock (`sp_getapplock` ที่ CardCode + NumAtCard)
7. สร้าง Approvals: `ApprovalType = AUTO`, `Status = APPROVED`, `DecidedBy = "AUTO (Approval ปิด)"`, `SubmittedBy` = ผู้กด พร้อม snapshot
8. สร้าง PostingQueue สถานะ `QUEUED`
9. เปลี่ยน Documents เป็น `APPROVED` และบันทึก Audit `AUTO_APPROVED`

| เหตุการณ์ | ผล |
|---|---|
| ปิด Approval ขณะมี `PENDING_APPROVAL` ค้าง | เอกสารที่ค้างต้องอนุมัติตามปกติ ไม่เปลี่ยนเอง |
| เปิด Approval กลับ ขณะมีงานใน PostingQueue | งานที่เป็น AUTO แล้วส่งต่อไป ไม่ย้อนมาขออนุมัติ |
| ผู้ใช้เปิดหน้า Review ค้างไว้แล้ว Admin สลับค่า | Submit หรือ Confirm & Post ได้ 409 พร้อมข้อความให้ทำใหม่ |
| ปิด Approval แล้วเอกสารถูก Return ก่อนหน้านั้น | แก้แล้วใช้ Confirm & Post ได้ |

## 5. เงื่อนไขก่อน Approve (#20)

ครบทุกข้อใน transaction เดียว ไม่ครบตอบ 409 หรือ 422:

- ผู้กดเป็น APPROVER (Admin ไม่มีสิทธิ์) และไม่ใช่ `SubmittedBy` ของรอบนั้น ใช้กับ Reject และ Return ด้วย
- Approvals รอบล่าสุดเป็น `PENDING` และ `approvalVersion` ตรงกับที่ผู้อนุมัติเปิดดู
- `SnapshotHash` ตรงกับ SO ปัจจุบัน
- Validation ใหม่ไม่มี ERROR และ PO ไม่ซ้ำภายใต้ `sp_getapplock`

## 6. ความสัมพันธ์กับ SalesOrderHeader.Status

| Document | Sales Order |
|---|---|
| NEED_MAPPING, MAPPED, VALIDATED, PENDING_REVIEW, NEED_REVIEW | DRAFT |
| PENDING_APPROVAL | PENDING_APPROVAL |
| APPROVED, POSTING, POSTING_UNKNOWN, RETRY_WAIT (ส่ง SAP) | APPROVED |
| COMPLETED | POSTED |
| ERROR (ส่ง SAP) | FAILED |
| REJECTED, DUPLICATE, CANCELLED | CANCELLED |

## 7. Test ที่ต้องมี

- ทุกคู่ from/to ที่ไม่อยู่ในตารางถูกปฏิเสธ (สร้าง test จากตาราง)
- สองคำขอเปลี่ยนสถานะพร้อมกัน สำเร็จได้คำขอเดียว
- Admin อนุมัติไม่ได้ และผู้ส่งอนุมัติเอกสารของตัวเองไม่ได้
- Confirm & Post ถูกปฏิเสธเมื่อ Approval เปิด และเมื่อมี Validation ERROR
- worker ตายก่อนและหลังแถว `SENDING` ได้ผล #29 และ #28 ตามลำดับ
- `POSTING_UNKNOWN` ถูก retry ไม่ได้จากทั้งสอง endpoint (`/documents/:id/retry` และ `/processing/jobs/:id/retry`)
- #37: Sales ยกเลิกได้เฉพาะของตัวเองที่ QUEUED (ของคนอื่น 404), Admin ทุกสถานะในตาราง แต่ไม่ได้หลังอนุมัติ, R/P ได้ 403, ไม่มีเหตุผล 400, ล้มกลาง transaction แล้วไม่มีอะไรเปลี่ยน, worker ไม่หยิบงานของเอกสารที่ยกเลิก, อัปโหลดไฟล์เดิมซ้ำได้ (`tests/db/documents.db.test.ts`)
