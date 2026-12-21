# PASS AI Sales Order Integration — Frontend

เว็บสำหรับนำเข้าใบสั่งซื้อ (PO) ของลูกค้า ตรวจข้อมูลที่ AI อ่านได้ อนุมัติ และส่งสร้าง Sales Order ใน SAP Business One

> **เวอร์ชันนี้เป็นต้นแบบที่ใช้ข้อมูลจำลองทั้งหมด** ไม่ได้เชื่อมต่อ SAP, SQL Server หรือ AI จริง และไม่ได้อ่านเนื้อหาจากไฟล์ที่อัปโหลด

## ติดตั้งและเปิดใช้งาน

ต้องมี Node.js 20.19 ขึ้นไป

```bash
cd frontend
npm install
npm run dev
```

เปิด http://localhost:5173/P-ss-SmartDocAi/

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `npm run dev` | เปิดเว็บสำหรับพัฒนา |
| `npm run build` | ตรวจ TypeScript และสร้างไฟล์ใน `dist/` |
| `npm run preview` | เปิดดูไฟล์ที่ build แล้ว (http://localhost:4173/P-ss-SmartDocAi/) |
| `node scripts/generate-samples.mjs` | สร้างไฟล์ PO ตัวอย่างใน `public/samples/` ใหม่ |

ถ้าต้องเปลี่ยนค่า Environment ให้คัดลอก `.env.example` เป็น `.env`

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `VITE_USE_MOCK_DATA` | `true` | ใช้ข้อมูลจำลอง ตั้งเป็น `false` เพื่อเรียก Backend (ยังไม่มี Backend) |
| `VITE_API_BASE_URL` | `http://localhost:3000/api` | ที่อยู่ Backend |

## บัญชีทดลอง

รหัสผ่านทุกบัญชีคือ `demo1234`

| Username | Role | หน้าที่เปิดได้ |
|---|---|---|
| `sales` | Sales | Dashboard, Upload, Documents, Sales Order History |
| `reviewer` | Reviewer | เหมือน Sales และเพิ่ม SO Review, Customer/Item Mapping, Processing Monitor |
| `approver` | Approver | Dashboard, Documents, Approval Center, Sales Order History, Audit Log |
| `admin` | Admin | ทุกหน้า |

บัญชี `sales2` ถูกปิดใช้งานไว้ เปิดได้ที่ User Management ผู้ใช้ที่เพิ่มใหม่ใช้รหัสผ่านเดียวกันนี้

## ลองใช้งาน

**ขั้นตอนหลัก:** ล็อกอินเป็น `admin` → Upload Document → รอประมาณ 10 วินาทีให้สถานะเป็น `PENDING_REVIEW` → SO Review → Submit for Approval → Approval Center → Approve → รอการส่ง SAP จำลอง → Sales Order History

| กรณี | เอกสาร / วิธีทำ |
|---|---|
| AI อ่านจำนวนผิด | `DOC-2026-0009` บรรทัดที่ 2 แก้ Quantity จาก 100 เป็น 10 แล้วยอดรวมจะตรงกับเอกสาร |
| AI อ่านราคาผิด | `DOC-2026-0010` แก้ UnitPrice บรรทัดที่ 1 เป็น 24 |
| ยังไม่ได้จับคู่ลูกค้าและสินค้า | `DOC-2026-0011` แก้ `CMAP-010` ให้ชี้ไป `C10010` และแก้รายการ `10-SF6002` ให้ชี้ไป `SF-6002` เอกสารจะเปลี่ยนเป็น `PENDING_REVIEW` เอง |
| ส่ง SAP แล้วไม่ทราบผล | `DOC-2026-0015` ต้องกด "ตรวจสอบผลใน SAP" ใน Processing Monitor ก่อนจึง Retry ได้ |
| Retry ครบจำนวนสูงสุด | `DOC-2026-0014` (3/3) กด Retry ไม่ได้จนกว่าจะเพิ่มค่าใน Settings → Retry Policy |
| ส่ง SAP ไม่สำเร็จ | เลือก "ผลจำลองการส่ง SAP" ใน Processing Monitor ก่อนกด Approve |
| ปิดขั้นตอน Approval | สวิตช์ใน Settings → Approval Rules หรือใน Approval Center (เป็นค่าเดียวกัน) |

ข้อมูลที่แก้จะอยู่ใน LocalStorage ของเบราว์เซอร์ เริ่มใหม่ได้ที่เมนูผู้ใช้มุมขวาบน → "รีเซ็ตข้อมูลจำลอง"

## Mapping มีผลกับ Validation อย่างไร

- Customer Mapping เทียบจากชื่อลูกค้าในเอกสาร ส่วน Item Mapping เทียบจากลูกค้าและรหัสสินค้าของลูกค้า
- ถ้า `CardCode` หรือ `ItemCode` ว่าง Validation เป็น **ERROR** และส่งต่อไม่ได้
- ถ้ามีรหัส SAP แล้ว แต่ไม่มี Mapping, Mapping ปิดใช้งาน หรือชี้ไปคนละรหัส Validation เป็น **WARNING** และยังส่งต่อได้
- เมื่อบันทึกหรือเปิดใช้งาน Mapping ระบบจะเติมช่องที่ยังว่างในเอกสารที่ยังแก้ไขได้ แต่ไม่ทับค่าที่มีอยู่
- Conversion Factor ใช้ตอนเติม `ItemCode`: จำนวนคูณด้วย Factor และราคาต่อหน่วยหารด้วย Factor

## โครงสร้างโค้ด

```
src/
├── pages/        หน้าจอทั้ง 13 หน้า
├── components/   ส่วนประกอบที่ใช้ร่วมกัน
├── services/     จุดเดียวที่หน้าเว็บใช้อ่านและแก้ข้อมูล มีทั้งแบบ mock และแบบเรียก Backend
├── mocks/        ข้อมูลจำลอง (seed.ts), ที่เก็บกลาง (store.ts) และตัวจำลองงานเบื้องหลัง (workflow.ts)
├── utils/        การคำนวณยอด, Validation, การจับคู่ Mapping, Export CSV
├── constants/    เมนูและสิทธิ์ (routes.ts), สถานะ, ค่าอ้างอิง SAP
└── types/        TypeScript Interfaces
```

ถ้าแก้โครงสร้างหรือข้อมูลเริ่มต้นใน `src/mocks/` ให้เพิ่มเลข `DB_VERSION` ใน `src/mocks/db-types.ts` เพื่อให้เบราว์เซอร์ที่เคยเปิดไว้สร้างข้อมูลใหม่

## ข้อจำกัดด้านความปลอดภัย

**ห้ามนำเวอร์ชันนี้ไปใช้งานจริงหรือใส่ข้อมูลลูกค้าจริง**

- **การล็อกอินเป็นของจำลอง** รหัสผ่านทดลองอยู่ในโค้ดฝั่งเบราว์เซอร์และเปิดดูได้
- **สิทธิ์ตาม Role ใช้ซ่อนเมนูและปุ่มเท่านั้น** ผู้ใช้แก้ LocalStorage เพื่อข้ามได้ การเปลี่ยน Role หรือปิดบัญชีมีผลเมื่อล็อกอินครั้งถัดไป
- **ข้อมูลใน LocalStorage ไม่เข้ารหัส** รวมถึง Audit Log ซึ่งแก้ไขหรือลบได้ จึงใช้เป็นหลักฐานไม่ได้
- **ไฟล์ที่อัปโหลดไม่ถูกส่งออกจากเบราว์เซอร์** และเปิดดูได้จนกว่าจะปิดหรือรีเฟรชหน้า
- **ช่อง SAP Password และ AI API Key แสดงแบบปิดบังและแก้ไขไม่ได้** ห้ามใส่ค่าจริงในช่องอื่นของ Settings
- **ห้ามใส่รหัสผ่าน API Key หรือข้อมูลเชื่อมต่อฐานข้อมูลในตัวแปร `VITE_*`** เพราะค่าจะถูกฝังในไฟล์ที่ทุกคนเปิดดูได้

ก่อนใช้งานจริง Backend ต้องตรวจการยืนยันตัวตน สิทธิ์ Validation การอนุมัติ ค่า `approvalEnabled` และ PO ซ้ำอีกครั้งทุกครั้ง หน้าเว็บต้องไม่เรียก SAP Service Layer หรือ SQL Server โดยตรง
