# PASS AI Sales Order Integration — แผนแบ่ง Phase

วาง `SPEC.md` และ `PHASES.md` ไว้ที่ `C:\Web\pass-mcp-server\` (ระดับเดียวกับ MCP Server เดิม)
Frontend จะถูกสร้างในโฟลเดอร์ใหม่ `C:\Web\pass-mcp-server\frontend\` จึงไม่ไปแตะโค้ด MCP Server เดิม

## วิธีใช้ให้ประหยัด token

1. **เปิดแชทใหม่ทุก Phase** (ใน Claude Code กด New Chat หรือพิมพ์ `/clear`) แชทยาวจะกิน token มากขึ้นทุกข้อความ
2. **ก๊อปคำสั่งของ Phase นั้นไปวางอย่างเดียว** ไม่ต้องแปะ spec ยาวซ้ำ เพราะ Claude จะอ่านจาก `SPEC.md` เอง
3. **ตรวจงานจบแต่ละ Phase ก่อนไปต่อ** รัน `npm run dev` ดูหน้าเว็บ ถ้ามีอะไรผิดให้แก้ในแชทเดิมของ Phase นั้น แล้วค่อยเปิดแชทใหม่สำหรับ Phase ถัดไป
4. **ถ้าโควตาใกล้หมดกลาง Phase** ให้สั่ง "สรุปสิ่งที่ทำไปแล้วและสิ่งที่เหลือลงไฟล์ PROGRESS.md" แล้วค่อยเปิดแชทใหม่สั่งว่า "ทำต่อตาม PROGRESS.md"
5. **อย่าให้ Claude รัน build ซ้ำหลายรอบโดยไม่จำเป็น** ทุก Phase สั่งไว้แล้วว่ารัน build ตอนท้ายครั้งเดียวแล้วแก้ error
6. Phase ที่ใหญ่ที่สุดคือ Phase 1 และ Phase 3 อาจต้องรอโควตารีเซ็ตระหว่างทาง ถือเป็นเรื่องปกติ

| Phase | เนื้อหา | ขนาดโดยประมาณ |
|---|---|---|
| 1 | ตั้งโปรเจกต์ + Design System + Layout + Mock Login + Shared Mock Store + Dashboard | ใหญ่ |
| 2 | Upload Document + Documents | กลาง |
| 3 | SO Review (หน้าจอสำคัญที่สุด) | ใหญ่ |
| 4 | Approval Center + Sales Order History + Processing Monitor | กลาง–ใหญ่ |
| 5 | Customer/Item Mapping + Audit Log + User Management + Settings + README + Build สุดท้าย | กลาง–ใหญ่ |

---

## Phase 1 — ฐานของโปรเจกต์ + Login + Dashboard

```
ทำ Phase 1 ตาม SPEC.md

ขอบเขต:
- ตรวจสอบ Project ปัจจุบันและ Node.js version ก่อน ห้ามแก้ไขหรือลบไฟล์ของ MCP Server เดิม
- สร้าง React + Vite + TypeScript ในโฟลเดอร์ frontend/ ติดตั้ง dependencies ตาม SPEC ข้อ 2
- Design System (theme Ant Design สี Navy/White/Light Gray, font Noto Sans Thai), สีสถานะจากส่วนกลาง และ StatusBadge ครบทุกสถานะในข้อ 6
- AppLayout, Sidebar ย่อ/ขยายได้ (เมนูครบ 3 กลุ่มตามข้อ 4), Header, Breadcrumb, PageHeader, LoadingState, EmptyState, ErrorState, ConfirmDialog, SummaryCard
- React Router ครบทุก route ของ 13 หน้าจอ หน้าที่ยังไม่ทำให้แสดง placeholder "อยู่ระหว่างพัฒนา"
- Mock Login (SCREEN 01) พร้อม Role Sales/Reviewer/Approver/Admin และซ่อนเมนูตาม Role
- Types ทั้งหมด, Shared Mock Data Store + LocalStorage และ mock data ตามข้อ 10 (ระยะแรกใช้ Documents 15, Items 15 ก็พอ)
- Service Layer ตามข้อ 11 (mock implementation) และไฟล์ .env.example
- Dashboard (SCREEN 02) ครบ Summary Cards, Charts และรายการตาม SPEC

ไม่ต้องทำหน้าจออื่นใน Phase นี้
จบแล้วรัน npm run build ครั้งเดียวและแก้ error จนผ่าน
สรุปเป็นภาษาไทยสั้น ๆ: ไฟล์ที่สร้าง, บัญชี mock login แต่ละ Role และคำสั่งเปิดเว็บ
```

## Phase 2 — Upload + Documents

```
ทำ Phase 2 ตาม SPEC.md (Phase 1 เสร็จแล้ว โค้ดอยู่ใน frontend/)

ขอบเขต:
- SCREEN 03 Upload Document และ component FileUploader ครบทุกข้อใน SPEC (drag & drop, หลายไฟล์, จำกัด 20 MB, preview, progress, ตรวจไฟล์ซ้ำด้วย SHA256, cancel/remove)
- เมื่ออัปโหลดสำเร็จ ให้เพิ่มเอกสารเข้า Shared Mock Store ด้วยสถานะ NEW/QUEUED
- SCREEN 04 Documents และ component DataTable, SearchFilter ที่ใช้ซ้ำได้ ครบ columns/features (search, filter, sort, pagination, retry ตามสถานะ, export CSV)
- Summary Card ใน Dashboard คลิกแล้วเปิด Documents พร้อม filter สถานะ

อ่านโค้ดเดิมเฉพาะส่วนที่จำเป็น ไม่ต้องสำรวจทั้งโปรเจกต์
จบแล้วรัน npm run build ครั้งเดียวและแก้ error จนผ่าน สรุปเป็นภาษาไทยสั้น ๆ
```

## Phase 3 — SO Review

```
ทำ Phase 3 ตาม SPEC.md (Phase 1–2 เสร็จแล้ว โค้ดอยู่ใน frontend/)

ขอบเขต: SCREEN 05 SO Review เท่านั้น
- Split screen 45:55 ปรับขนาดได้
- DocumentViewer (PDF + รูปภาพ, page nav, zoom, rotate, fit width, full screen, download) และสร้างไฟล์ PDF ตัวอย่างที่ไม่มีข้อมูลลูกค้าจริงไว้ใน public/
- SalesOrderForm (SO Header), EditableItemTable (เพิ่ม/ลบ/แก้ไขแถว), Document Summary
- Price Mode ก่อน VAT / รวม VAT โดยไม่คำนวณภาษีซ้ำ แยก logic คำนวณไว้ใน utils
- ValidationPanel 8 หัวข้อ แสดง PASS/WARNING/ERROR และ highlight field ที่ AI ไม่มั่นใจหรือ mapping ไม่สำเร็จ
- ปุ่ม Save Draft, Validate, Reset Changes, Reject, Submit for Approval (ห้าม submit ถ้ามี ERROR) อัปเดตสถานะใน Shared Mock Store และบันทึก Audit Log
- Mock data อย่างน้อย 1 เอกสารที่ AI อ่าน Quantity ผิด ให้แก้แล้วยอดรวมคำนวณใหม่ได้จริง

จบแล้วรัน npm run build ครั้งเดียวและแก้ error จนผ่าน สรุปเป็นภาษาไทยสั้น ๆ พร้อมขั้นตอนทดลองเคส Quantity ผิด
```

## Phase 4 — Approval + SO History + Processing Monitor

```
ทำ Phase 4 ตาม SPEC.md (Phase 1–3 เสร็จแล้ว โค้ดอยู่ใน frontend/)

ขอบเขต:
- SCREEN 06 Approval Center + ApprovalDialog (Approve / Reject / Return for Correction พร้อมเหตุผล) ใช้ DocumentViewer และ SO แบบ Read Only ที่มีอยู่แล้ว แสดงประวัติการแก้ไขและผล Validation
- Approve → APPROVED → เข้า Mock Posting Queue แล้วจำลองผลเป็น COMPLETED (สร้าง SAP DocEntry/DocNum จำลอง) หรือ ERROR/POSTING_UNKNOWN
- Return for Correction → กลับไป SO Review และต้องอนุมัติใหม่ / Reject → REJECTED พร้อมเหตุผล
- SCREEN 07 Sales Order History ครบ columns/features
- SCREEN 10 Processing Monitor 4 tabs, retry failed job, POSTING_UNKNOWN ห้าม retry ตรง
- AuditTimeline component สำหรับประวัติ
- เปิด/ปิด Approval ตาม SPEC SCREEN 06 หัวข้อ "Approval On/Off": ค่า approvalEnabled ใน Shared Mock Store (ค่าเริ่มต้น = เปิด) สวิตช์ลัดที่ Approval Center เฉพาะ Admin พร้อมยืนยัน+เหตุผล+Audit Log
  - ปิดแล้ว SO Review ใช้ปุ่ม Confirm & Post → APPROVED (Approved By = AUTO) → Posting Queue ทันที ยังห้ามมี Validation ERROR
  - แสดงแถบเตือนใน Approval Center, Tag "Approval: ปิด" ที่ Header, Tag "อนุมัติอัตโนมัติ" ใน SO History
  - เอกสารที่ PENDING_APPROVAL ค้างอยู่ก่อนปิด ยังต้องอนุมัติตามปกติ

จบแล้วรัน npm run build ครั้งเดียวและแก้ error จนผ่าน สรุปเป็นภาษาไทยสั้น ๆ พร้อมขั้นตอนทดลอง workflow Upload → Review → Approve → SO History ทั้งแบบเปิดและปิด Approval
```

## Phase 5 — Master Data + Administration + ปิดงาน

```
ทำ Phase 5 ตาม SPEC.md (Phase 1–4 เสร็จแล้ว โค้ดอยู่ใน frontend/)

ขอบเขต:
- SCREEN 08 Customer Mapping และ SCREEN 09 Item Mapping (add/edit, ค้นหา SAP master data จาก mock, activate/deactivate, mapping history) และให้ผล mapping ส่งผลต่อ Validation ใน SO Review
- SCREEN 11 Audit Log (search, filter, timeline, export)
- SCREEN 12 User Management + Permission Matrix
- SCREEN 13 Settings 7 tabs ใช้ค่าจำลองทั้งหมด secret fields แสดงแบบ masked
- Tab Approval Rules ใช้สวิตช์ Enable Approval ที่ผูกกับค่า approvalEnabled เดิมจาก Phase 4 (ห้ามสร้างค่าซ้ำ)
- เพิ่ม mock data ให้ครบจำนวนตาม SPEC ข้อ 10 (Documents 30, Items 30 ฯลฯ)
- ตรวจ responsive (desktop/tablet/mobile) และ console error ทุกหน้า
- สร้าง frontend/README.md วิธีติดตั้ง ใช้งาน บัญชี mock และข้อจำกัดด้านความปลอดภัย

จบแล้วรัน npm run build และแก้ error จนผ่าน สรุปผลทั้งโปรเจกต์เป็นภาษาไทยพร้อมคำสั่งเปิดเว็บไซต์
```
