# CHECKLIST

อัปเดตล่าสุด: 2026-12-22 (หลัง commit BE-3 `7b0ec60` ปิด OC-5 และ OC-7)
ที่มา: `PROJECT_CONTEXT.md` ข้อ 15–16, `BACKEND_PHASES.md`, `PROGRESS.md`, `backend/docs/ARCHITECTURE.md` ข้อ 8–9 และผลตรวจจริงล่าสุด

| สถานะ | ความหมาย |
|---|---|
| ✅ เสร็จแล้ว | type check, build, test ผ่านครบ ไม่มี error และ commit แล้ว |
| ⏳ รอดำเนินการ | ยังไม่เริ่ม กำลังทำ หรือรอข้อมูลจากผู้ใช้ (ระบุว่ารออะไร) |
| 🔧 แก้ไขการทำงานใหม่ | พบ error หรือต้องแก้ (ระบุสาเหตุและวิธีแก้) |

ส่วนที่ไม่มีชุด test อัตโนมัติ (Frontend) ผลตรวจจะเขียนไว้ตรง ๆ ว่า "ไม่มี test อัตโนมัติ" งานเขียน test อยู่ใน BE-11

## ผลตรวจล่าสุด (2026-12-22)

| ส่วน | Type check | Build | Test |
|---|---|---|---|
| Backend | `npm run typecheck` ผ่าน | `npm run build` ผ่าน | `npm test` 72/72 ผ่าน (รวม DB test 13 ข้อกับ `PASS_AI_SO_DEV`) 3 รอบติดกัน |
| Frontend | `tsc -b` ผ่าน | `vite build` ผ่าน | ไม่มี test อัตโนมัติ |

## งาน

| งาน | สถานะ | ผลตรวจ | commit | หมายเหตุ |
|---|---|---|---|---|
| FE-1 Setup, Design System, Layout, Mock Login, Dashboard | ✅ | tsc + build ผ่าน, ไม่มี test อัตโนมัติ | `4b3de8d` | |
| FE-2 Upload Document + Documents | ✅ | tsc + build ผ่าน, ไม่มี test อัตโนมัติ | `4b3de8d` | |
| FE-3 SO Review | ✅ | tsc + build ผ่าน, ไม่มี test อัตโนมัติ | `4b3de8d` | |
| FE-4 Approval Center + SO History + Processing Monitor | ✅ | tsc + build ผ่าน, ไม่มี test อัตโนมัติ | `b54bafd` | |
| FE-5 Mapping + Audit Log + User Mgmt + Settings | ✅ | tsc + build ผ่าน, ตรวจในเบราว์เซอร์ 37 ข้อตอนจบ phase (สคริปต์ชั่วคราว ไม่อยู่ใน repo) | `4c0427e` | บั๊กฟอร์มแก้ไขว่างแก้แล้ว (`PROGRESS.md` ข้อ 2) |
| Deploy Frontend ขึ้น GitHub Pages | ✅ | workflow `deploy-pages.yml` | `4b4abee` | push ขึ้น `main` แล้ว deploy อัตโนมัติ |
| BE-1 Architecture, DB Schema, API Contract | ✅ | เอกสารเท่านั้น ไม่มีโค้ดให้ตรวจ ผู้ใช้อนุมัติ 2026-12-21 | `3f65976` | `backend/docs/` |
| BE-2 Backend Setup + SQL Server + Migration + Health | ✅ | typecheck + build + test ผ่าน, `GET /api/health` 200 กับ DB จริง | `20c26c3` | migration 0001–0004, ผลใน `ARCHITECTURE.md` ข้อ 8 |
| BE-3 Authentication + RBAC + User Management | ✅ | typecheck + build + test 72/72 ผ่าน, ตรวจกับ API จริงผ่าน 20/20 ข้อ, seed ซ้ำไม่สร้างผู้ใช้ซ้ำและไม่ทับรหัสที่เปลี่ยนแล้ว | `7b0ec60` | migration 0005, ผลใน `ARCHITECTURE.md` ข้อ 8.1 ส่วน Frontend ที่ต่อ API จริงตรวจแค่ tsc + build ดูแถวถัดไป |
| ผู้ใช้ลอง login เองบนหน้าเว็บ (ไม่ใช้ mock) | ⏳ | — | — | รอผู้ใช้ลองตามวิธีที่ให้ไว้ (backend `npm run dev` + frontend `.env.local` ตั้ง `VITE_USE_MOCK_DATA=false`) ถ้าพบปัญหาจะเปลี่ยน BE-3 เป็น 🔧 |
| Push commit ขึ้น GitHub | ⏳ | — | `3f65976`, `20c26c3`, `7b0ec60` | รอผู้ใช้สั่ง: `main` นำหน้า `origin/main` 3 commit (push แล้ว Pages จะ deploy ใหม่) |
| BE-4 Upload + เก็บไฟล์ใน SQL + Documents API + เชื่อม UI | ⏳ | — | — | ยังไม่เริ่ม เป็นงานถัดไป ไม่ต้องรอข้อมูลจากผู้ใช้ |
| BE-5 Processing Queue + Worker + PDF Extraction + Mock AI | ⏳ | — | — | ยังไม่เริ่ม ต้องรอ BE-4 |
| BE-6 Claude API (อ่านเอกสารจริง) | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D3: API key, งบต่อเดือน, ผลพิจารณา PDPA |
| BE-7 SAP Master Data + Customer/Item Mapping | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D2: Service Layer URL, Company DB ทดสอบ, user integration (ใช้ Mock SAP ไปก่อนได้) |
| BE-8 Business Validation + SO Review API | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D6: กรอก `backend/docs/BUSINESS_RULES.md` |
| BE-9 Human Approval + approvalEnabled + Settings + Audit Log | ⏳ | — | — | ยังไม่เริ่ม |
| BE-10 SAP Posting Worker + Duplicate Prevention + SO History + Dashboard | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D2 และ UDF `U_PASS_IntegrationId` จาก SAP Admin |
| BE-11 Security Hardening + Integration Test + Deployment | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D5: เครื่อง Production, domain, HTTPS certificate, ผู้ดูแล backup รวมงานเขียน test อัตโนมัติของ Frontend เส้นทางหลัก Login → Upload → Review → Approve → SO History (เดิมคือข้อค้าง OC-5) |

## ข้อค้างที่ไม่ขวางงาน

| # | เรื่อง | รายละเอียด | ทำเมื่อ |
|---|---|---|---|
| OC-1 | Vitest ล้มทุกไฟล์พร้อมกันเป็นบางช่วง (OI-1) | `TypeError: Cannot read properties of undefined (reading 'config')` ที่ `describe(...)` เป็นปัญหาใน Vitest 5.1.2 ยัง reproduce ตามสั่งไม่ได้ เจอแล้วรันใหม่ และอย่ารัน `npm test` ซ้อนกับ run อื่น รายละเอียดใน `ARCHITECTURE.md` ข้อ 8.1 | อัปเกรด Vitest หรือก่อน BE-11 |
| OC-2 | Rate limit login เก็บในหน่วยความจำ (OI-2) | restart แล้วตัวนับหาย ใช้หลาย instance ไม่ได้ | BE-11 ถ้า deploy หลาย instance |
| OC-3 | แยก account migration กับแอป | Dev ใช้ `pass_ai_dev` (db_owner) ทั้งสองงาน Production ห้ามทำแบบนี้ (`ARCHITECTURE.md` ข้อ 9.1) | BE-11 |
| OC-4 | ให้ระบบเชื่อ certificate ของ SQL Server จริง | Dev ตั้ง `DB_TRUST_SERVER_CERTIFICATE=true` (`ARCHITECTURE.md` ข้อ 9.2) | BE-11 |
| OC-6 | Settings ที่บันทึกได้แต่ยังไม่มีผล | ภาษา, เขตเวลา, ระยะเวลา retry, อีเมล (`PROGRESS.md` ข้อ 4) | BE-9 |
