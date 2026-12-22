# PROGRESS — Phase 5

> **ไฟล์นี้เป็นบันทึกของ Frontend Phase 5 (2026-12-21) ไม่อัปเดตแล้ว** สถานะปัจจุบันและผลตรวจล่าสุดของทุกงานดูที่ [CHECKLIST.md](CHECKLIST.md)
> ข้อความด้านล่างที่ว่า `phase-5` ยังไม่ได้ push ล้าสมัยแล้ว commit Phase 5 (`4c0427e`) อยู่ใน `origin/main` แล้ว

อัปเดตล่าสุด: 2026-12-21

**สถานะ:** งานตามขอบเขต Phase 5 ใน [PHASES.md](PHASES.md) เสร็จครบ บั๊กฟอร์มแก้แล้ว `npm run build` ผ่าน commit ไว้ที่ branch `phase-5` ยังไม่ได้ push

ทุกอย่างเป็น Mock Data ไม่ได้ต่อ SAP, SQL Server หรือ AI จริง ข้อกำหนดอยู่ใน [SPEC.md](SPEC.md) ส่วนวิธีติดตั้งและบัญชีทดสอบอยู่ใน [frontend/README.md](frontend/README.md)

## 1. ทำไปแล้ว

พาธในหัวข้อนี้นับจาก `frontend/src/`

| งาน | สิ่งที่ได้ | ไฟล์หลัก |
|---|---|---|
| SCREEN 08–09 Customer / Item Mapping | เพิ่ม แก้ไข ค้นหา SAP Master Data เปิด/ปิดใช้งาน ดูประวัติ | `pages/mapping/`, `services/mapping-mock.ts` |
| Mapping มีผลต่อ Validation | เติม Mapping ที่ขาดแล้วเอกสารไปต่อจาก `NEED_MAPPING` เป็น `PENDING_REVIEW` เอง ปิด Mapping แล้ว SO Review ขึ้น WARNING | `utils/so-validation.ts`, `utils/mapping.ts`, `mocks/workflow.ts` |
| SCREEN 11 Audit Log | ค้นหา กรอง Timeline และ Export ตามตัวกรอง | `pages/administration/AuditLogPage.tsx` |
| SCREEN 12 User Management | จัดการผู้ใช้และ Permission Matrix | `UserManagementPage.tsx`, `PermissionMatrix.tsx` ใน `pages/administration/` |
| SCREEN 13 Settings | 7 แท็บ ค่าจำลองทั้งหมด Secret Fields แสดงแบบ Masked | `pages/administration/SettingsPage.tsx` |
| Enable Approval | ใช้ `approvalEnabled` ค่าเดียวกับ Phase 4 สวิตช์ใน Settings และ Approval Center ตรงกัน | `components/ApprovalToggle.tsx` |
| Mock Data ตาม SPEC §10 | Documents 30, Items 30, Customers 10, Posted SO 15, Pending Approvals 5, Failed Jobs 3, Users 5 | `mocks/seed.ts`, `mocks/items.ts` |

งานประกอบ:
- `DB_VERSION` เป็น 5 ข้อมูลจำลองเดิมในเบราว์เซอร์จะถูกรีเซ็ตเมื่อเปิดครั้งแรก
- เพิ่ม PDF ตัวอย่าง `DOC-2026-0016` ถึง `0030` ใน `frontend/public/samples/`
- สร้าง `frontend/README.md` และอัปเดตสถานะเฟสใน `PROJECT_CONTEXT.md`
- ลบ `PlaceholderPage.tsx` ที่ไม่มีหน้าไหนใช้แล้ว และย้าย `ApprovalToggle.tsx` จาก `pages/approval/` ไป `components/`

## 2. บั๊กฟอร์มแก้ไขว่างเปล่า — แก้แล้ว

- **อาการ:** เพิ่มผู้ใช้แล้วกด Edit ทันที ช่อง Username, ชื่อ, อีเมล และแผนกว่าง พร้อมข้อความเตือนให้กรอก พบบน production build
- **สาเหตุ (วิเคราะห์จากโค้ด):** Modal ทุกครั้งที่เปิดใช้ `form` ตัวเดียวกันของหน้า ร่วมกับ `preserve={false}` และ `key` ที่เปลี่ยนตามรายการ ถ้าเปิดใหม่ก่อน Modal เดิมปิดสนิท `initialValues` จะไม่ถูกใส่
- **วิธีแก้:** แยก Modal กับฟอร์มเป็นคอมโพเนนต์ย่อยที่มี `Form.useForm()` ของตัวเอง และ mount ใหม่ทุกครั้งที่เปิด
- **จุดที่แก้:** `UserEditor`, `CustomerMappingEditor` และ `ItemMappingEditor` ในไฟล์ของแต่ละหน้า สองหน้าหลังแก้เพราะเขียนแบบเดียวกัน
- **ผลทดสอบ:** ทั้งสามฟอร์มมีค่าครบเมื่อเปิดแก้ไขทันทีหลังเพิ่ม ส่วนการยกเลิกแล้วเปิดรายการอื่นทดสอบเฉพาะ Customer Mapping และผ่าน

ถ้าเพิ่มฟอร์มใน Modal ใหม่ ให้ใช้รูปแบบเดียวกันนี้

### แก้ข้อจำกัดที่ค้างไว้เพิ่มอีก 2 ข้อ

- **`Worker was terminated` เมื่อออกจากหน้าก่อน PDF โหลดเสร็จ:** `DocumentViewer` โหลดไฟล์เองและยกเลิกเมื่อออกจากหน้า แทนการส่ง URL ให้ pdf.js ทดสอบสลับหน้าระหว่างโหลด ก่อนแก้พบ 23 ครั้งจากการโหลด 78 ครั้ง หลังแก้ไม่พบเลยจาก 77 ครั้ง
- **จำนวน Retry สูงสุด:** งานที่ Retry ครบแล้วจะกดซ้ำไม่ได้ ทั้งใน Processing Monitor และ Documents พร้อมบอกเหตุผล ใช้ค่าปัจจุบันจาก Settings กับทุกงานทันที ตัวอย่างคือ `DOC-2026-0014` (3/3)

## 3. ผลการตรวจบน build ล่าสุด

- `npm run build` ผ่าน ไม่มี error
- ทดสอบเฉพาะส่วนที่แก้ล่าสุด (Retry, PDF ตัวอย่าง, PDF ที่อัปโหลด และไฟล์หาย) ผ่านทั้งหมด
- ก่อนแก้ 2 ข้อล่าสุด: ทดสอบการใช้งานในเบราว์เซอร์ผ่านทั้ง 37 ข้อ รวมเส้นทางอัปโหลด → ตรวจ → อนุมัติ → `COMPLETED`
- ก่อนแก้ 2 ข้อล่าสุด: ทุกหน้าที่ความกว้าง 1440, 820 และ 390 px ไม่มีส่วนล้นจอ และไม่มี console error

สคริปต์ทดสอบเป็นไฟล์ชั่วคราวนอกโปรเจกต์ ใน repo ยังไม่มีชุดทดสอบอัตโนมัติ

## 4. สิ่งที่เหลือ

**ต้องให้เจ้าของโปรเจกต์ตัดสินใจ**
- [ ] ตรวจงานแล้ว merge `phase-5` เข้า `main` และ push การ push ขึ้น `main` จะ deploy ขึ้น GitHub Pages อัตโนมัติ

**ข้อจำกัดที่ยังอยู่ (ไม่ขวางการใช้งานต้นแบบ)**
- [ ] Settings ที่บันทึกได้แต่ยังไม่มีผล: ภาษา, เขตเวลา, ระยะเวลา retry และอีเมล

**ก่อนใช้งานจริง (นอกขอบเขต Phase 5)**
- [ ] Backend สำหรับยืนยันตัวตน ตรวจสิทธิ์ และเก็บ Secret ตอนนี้สิทธิ์ตรวจเฉพาะฝั่งหน้าเว็บ
- [ ] เชื่อม SAP, SQL Server และ AI ผ่าน Backend เท่านั้น ลำดับงานอยู่ใน `PROJECT_CONTEXT.md` §15

## 5. เปิดเว็บและตรวจซ้ำ

```powershell
cd C:\Web\pass-mcp-server\frontend
npm install
npm run dev      # http://localhost:5173/P-ss-SmartDocAi/
npm run build    # ตรวจ TypeScript และ build
```
