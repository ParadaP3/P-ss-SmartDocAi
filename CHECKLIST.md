# CHECKLIST

อัปเดตล่าสุด: 2026-12-24 (ผู้ใช้ลอง BE-5 บนเว็บผ่าน, OC-10 สถานะงาน CANCELLED, สำรองฐานข้อมูล DEV แล้วรอตรวจไฟล์)
ที่มา: `PROJECT_CONTEXT.md` ข้อ 15–16, `BACKEND_PHASES.md`, `PROGRESS.md`, `backend/docs/ARCHITECTURE.md` ข้อ 8–9 และผลตรวจจริงล่าสุด

| สถานะ | ความหมาย |
|---|---|
| ✅ เสร็จแล้ว | type check, build, test ผ่านครบ ไม่มี error และ commit แล้ว |
| ⏳ รอดำเนินการ | ยังไม่เริ่ม กำลังทำ หรือรอข้อมูลจากผู้ใช้ (ระบุว่ารออะไร) |
| 🔧 แก้ไขการทำงานใหม่ | พบ error หรือต้องแก้ (ระบุสาเหตุและวิธีแก้) |

ส่วนที่ไม่มีชุด test อัตโนมัติ (Frontend) ผลตรวจจะเขียนไว้ตรง ๆ ว่า "ไม่มี test อัตโนมัติ" งานเขียน test อยู่ใน BE-11

## ผลตรวจล่าสุด (2026-12-24 หลังทำ OC-10)

| ส่วน | Type check | Build | Test |
|---|---|---|---|
| Backend | `npm run typecheck` ผ่าน | `npm run build` ผ่าน | `npm test` 16 ไฟล์ 186/186 ผ่าน (รันจาก `C:\` ตัวใหญ่ DB test รันกับ `PASS_AI_SO_DEV` จริง) |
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
| BE-1 Architecture, DB Schema, API Contract | ✅ | เอกสารเท่านั้น ไม่มีโค้ดให้ตรวจ ผู้ใช้อนุมัติ 2026-12-21 | `d5843e8` | `backend/docs/` |
| BE-2 Backend Setup + SQL Server + Migration + Health | ✅ | typecheck + build + test ผ่าน, `GET /api/health` 200 กับ DB จริง | `daba5e3` | migration 0001–0004, ผลใน `ARCHITECTURE.md` ข้อ 8 |
| BE-3 Authentication + RBAC + User Management | ✅ | typecheck + build + test 72/72 ผ่าน, ตรวจกับ API จริงผ่าน 20/20 ข้อ, seed ซ้ำไม่สร้างผู้ใช้ซ้ำและไม่ทับรหัสที่เปลี่ยนแล้ว | `cd1c7df` | migration 0005, ผลใน `ARCHITECTURE.md` ข้อ 8.1 ส่วน Frontend ที่ต่อ API จริงตรวจแค่ tsc + build ดูแถวถัดไป |
| ผู้ใช้ลอง login เองบนหน้าเว็บ (ไม่ใช้ mock) | ✅ | ผู้ใช้ลอง login เองบนหน้าเว็บ ทั้ง 4 role เห็นหน้าจอตามสิทธิ์ (แจ้งเมื่อ 2026-12-22) | `cd1c7df` | ตรวจด้วยมือโดยผู้ใช้ ไม่มี test อัตโนมัติของ Frontend |
| โลโก้ P@ss-SmartDocAI มุมซ้ายบน sidebar ทุกหน้า (ขยายราว 1.3 เท่าตามที่ขอ) | ✅ | tsc + build ผ่าน (2026-12-24), ผู้ใช้ดูบนหน้าเว็บจริงแล้วโอเค (แจ้งเมื่อ 2026-12-24) | `d041814` | ตรวจด้วยมือโดยผู้ใช้ ไม่มี test อัตโนมัติของ Frontend |
| Push commit ขึ้น GitHub | ✅ | ตรวจก่อน push (2026-12-24): ไม่มี `.env` จริง, ไม่มีรหัสผ่านจริง (มีแค่ค่าปลอมใน test), ไม่มีเอกสารลูกค้า, ลบชื่อเครื่อง SAP ภายในและชื่อ Company DB ทดสอบออกจากทั้ง 10 commit แล้ว (แทนด้วย `<sap-server>` และ `SAP_COMPANY_TEST_DB`) ค้นซ้ำทุก commit ไม่เหลือ, commit ที่ push แล้วไม่มีชื่อเหล่านี้, typecheck + build + test 149/149 ผ่านหลังเขียน commit ใหม่, push แบบปกติ (ไม่ force) แล้ว GitHub Actions `Deploy frontend to GitHub Pages` สำเร็จ และเปิดเว็บจริงใน Chrome headless โหมด mock ผ่าน (ยกเลิกเอกสาร, ทุก role, 12 หน้า, ไม่เรียก backend, ไม่มี JS error) | `d5843e8` ถึง `a47a7b1` | สำรองของเดิมไว้ใน branch `backup/pre-scrub-2026-12-24` เฉพาะในเครื่อง (ห้าม push) request ออกนอกเว็บมีแค่ Google Fonts ที่มีอยู่เดิม |
| Push รอบ BE-5 + OC-10 ขึ้น GitHub | ✅ | ตรวจก่อน push (2026-12-24) ทั้ง 8 commit `f09b985` ถึง `a2a8fb8` ทั้ง diff และข้อความ commit: ไม่มีไฟล์ `.env` หรือไฟล์เอกสาร, ค่าใน `.env` ไม่ปรากฏ, ชื่อเครื่อง SAP และ Company DB ที่เคยลบออกไม่ปรากฏ, ชื่อเต็มและอีเมลผู้ใช้ใน DB ไม่ปรากฏ, ชื่อไฟล์ที่อัปโหลดที่พบมีแค่ชื่อไฟล์ทดสอบปลอมจาก `npm run testfiles` (ค้นทั้งแบบตรงตัวและไม่สนตัวพิมพ์) push `main` แบบปกติ (ไม่ force) branch backup ไม่ได้ push, workflow GitHub Pages ของ `a2a8fb8` success, หน้าเว็บและไฟล์ JS ตอบ 200 และไฟล์ Processing Monitor บนเว็บมีป้าย "ยกเลิกแล้ว" | `a2a8fb8` | ชื่อและอีเมลผู้เขียนใน metadata ของ commit เป็นค่า git เดิมเหมือน commit ที่ push ไปแล้วทั้งหมด |
| BE-4 Upload + เก็บไฟล์ใน SQL + Documents API + เชื่อม UI | ✅ | migration 0006 รันกับ `PASS_AI_SO_DEV` แล้ว (ผู้ใช้อนุมัติ), typecheck + build ผ่าน, `npm test` 131/131 ไม่มีข้าม (DB test BE-4 12 ข้อ รวม test ใหม่: by-hash และ 409 ของเอกสารคนอื่นมีแค่เลขเอกสาร + สถานะ), ตรวจกับ API จริง 13/13 ผ่าน (Sales ขอเอกสาร/ไฟล์ของคนอื่น = 404, ไฟล์ 1.5 MB โหลดกลับมา SHA256 ตรง), frontend tsc + build ผ่าน | `d633917` | ผลใน `ARCHITECTURE.md` ข้อ 8.2 ส่วนหน้าเว็บจริงดูแถวถัดไป |
| ผู้ใช้ลองอัปโหลดบนหน้าเว็บ | ✅ | ผู้ใช้ลองบนหน้าเว็บจริง (ไม่ใช้ mock) ผ่านครบ 8 ข้อ (แจ้งเมื่อ 2026-12-23) | `d633917` | ตรวจด้วยมือโดยผู้ใช้ ไม่มี test อัตโนมัติของ Frontend |
| BE-4.1 ยกเลิกเอกสาร (CANCELLED) | ✅ | migration 0007 รันกับ `PASS_AI_SO_DEV` แล้ว (ผู้ใช้อนุมัติ), typecheck + build ผ่าน, `npm test` 149/149 ไม่มีข้าม (DB test เอกสาร 20 ข้อรันจริง รวม 8 ข้อของ BE-4.1), ตรวจกับ API จริงทุก role 46/46 ผ่าน (ยกเลิกแล้วอัปโหลดไฟล์เดิมซ้ำได้ แถวและไฟล์เดิมยังอยู่ SHA256 ตรง), frontend tsc + build ผ่าน | `9d7a4d6` | ผลใน `ARCHITECTURE.md` ข้อ 8.3 Admin ยกเลิก `PENDING_APPROVAL` ได้ (ผู้ใช้ตัดสิน) BE-9 ต้องยกเลิกคำขออนุมัติไปด้วย หน้าเว็บดูแถวถัดไป |
| ผู้ใช้ลองยกเลิกเอกสารบนหน้าเว็บ | ✅ | ผู้ใช้ลองยกเลิกเอกสารบนหน้าเว็บจริงแล้วผ่าน (แจ้งเมื่อ 2026-12-24) | `9d7a4d6` | ตรวจด้วยมือโดยผู้ใช้ ไม่มี test อัตโนมัติของ Frontend โหมด mock ตรวจแยกในแถว Push |
| BE-5 Processing Queue + Worker + PDF Extraction + Mock AI | ✅ | migration 0008 รันกับ `PASS_AI_SO_DEV` แล้ว (ผู้ใช้อนุมัติ), typecheck + build ผ่าน, `npm test` 184/184 ไม่มีข้าม (DB test worker 19 ข้อ: สอง worker พร้อมกันไม่ได้งานซ้ำ, worker ตายแล้วกู้ต่อได้, ตายซ้ำจนครบแล้ว ERROR, ข้ามเอกสาร CANCELLED, ยกเลิกระหว่างประมวลผลไม่เขียนทับ, สถานะข้ามขั้นถูกปฏิเสธ), worker จริงทำเอกสาร QUEUED 5 รายการเป็น NEED_MAPPING และ CANCELLED 12 รายการไม่เปลี่ยน, ปิด worker แบบบังคับกลางงานแล้วเปิดใหม่ทำต่อได้, ตรวจ API + หน้าเว็บจริง 19/19 ผ่าน, frontend tsc + build ผ่าน | `f09b985` | ผลใน `ARCHITECTURE.md` ข้อ 8.4 Processing Monitor เฉพาะ Admin (ผู้ใช้ตัดสิน) หน้าเว็บดูแถวถัดไป |
| ผู้ใช้ลองใช้ worker และ Processing Monitor บนหน้าเว็บ | ✅ | ผู้ใช้ลองบนหน้าเว็บจริงด้วยไฟล์ทดสอบจาก `npm run testfiles` ครบ 11 ไฟล์แล้วผ่าน (แจ้งเมื่อ 2026-12-24) | `f09b985` | ตรวจด้วยมือโดยผู้ใช้ ไม่มี test อัตโนมัติของ Frontend |
| สคริปต์สร้างไฟล์ทดสอบอัปโหลด `npm run testfiles` (backend) | ✅ | typecheck + build + test 184/184 ผ่าน (2026-12-24), รันสคริปต์ 2 รอบ: ตรวจตัวเองผ่านทุกข้อ (01 และ 02 อ่านด้วย pdf-parse + regex ของ Mock AI ได้ PO, Tax ID, ชื่อลูกค้า, รายการ 8 และ 36 รายการ, คำอธิบายไทยตรงทุกตัว, Sub Total/VAT/Grand Total ตรง, 02 มี 3 หน้า, 03 ดึงข้อความได้ 0 ตัว, 09 SHA256 เท่ากับ 01, 11 ขนาด 21 MB), สองรอบไม่มี SHA256 หรือเลข PO ซ้ำกัน, เปิดดู 01–05 ด้วยตาแล้ว ภาษาไทยแสดงถูก | `5bc69fc` | ไฟล์อยู่ที่ `C:\Web\pass-test-files\<วันที่-เวลา>\` นอก repo ใช้ Edge (headless) ทำรูป PNG, System.Drawing ทำ JPG, PDF เขียนเองฝังฟอนต์ Tahoma (`backend/scripts/lib/simplePdf.ts`) ไม่ติดตั้ง package เพิ่ม ใช้ได้บน Windows เท่านั้น |
| ล้างข้อมูลทดสอบ DOC-2026-0001 ถึง 0018 ใน `PASS_AI_SO_DEV` (ครั้งเดียว ผู้ใช้อนุมัติตัวเลือก 1) | ✅ | ก่อนลบ: ปิด worker, ผู้ใช้ยกเลิกบนเว็บจน CANCELLED ครบ 18, นับใหม่ตรงกับที่เสนอ; ลบใน transaction เดียว (ตรวจชื่อ DB, จำนวนแถวไม่ตรง = rollback): DocumentFiles 18, ProcessingQueue 19, DocumentExtractions 6, JobLogs 34 ไม่แตะ AuditLogs (231 แถวเท่าเดิม), constraint, trigger และตัวนับเลขเอกสาร (DOC/2026 = 26); หลังลบผ่าน API จริง: Documents ปกติ 8 รายการ (0019–0026), กรอง CANCELLED 18, เปิดไฟล์ 8 รายการได้ 200, ไฟล์ที่ลบได้ 410 "ไฟล์ถูกลบออกจากระบบแล้ว", Dashboard 200, Processing jobs 8 งาน (FAILED 2), typecheck + build + test 185/185 ผ่าน | `0930218` | ปิด OC-11 แล้ว (DOC-2026-0001 และ 0002 ไม่มีไฟล์ให้อ่านแล้ว) แถว Documents 18 แถวเก็บไว้เพราะ AuditLogs 60 แถวอ้างถึงผ่าน FK (ลบไม่ได้โดยไม่แตะ audit/constraint) เปิดไฟล์ที่ไม่มีเนื้อไฟล์เปลี่ยนจาก 404 เป็น 410 `FILE_DELETED` พร้อม test ใหม่ ไม่ได้เพิ่มปุ่มหรือ API ลบ Dashboard ของ backend ยังเป็นตัวเลข 0 (BE-10) และ `/audit-logs` ยังไม่มีใน backend (BE-9) เป็นแบบนี้ก่อนลบอยู่แล้ว ไม่ได้ตรวจหน้าเว็บด้วยตา |
| OC-10 สถานะงาน CANCELLED ใน Processing Monitor | ✅ | typecheck + build ผ่าน, `npm test` 186/186 ไม่มีข้าม (test ใหม่ใน `tests/db/worker.db.test.ts`: งานของเอกสารที่ยกเลิกส่งเป็น `CANCELLED` ไม่ใช่ `FAILED`, Retry ไม่ได้พร้อมเหตุผล, ไม่เข้ากฎ Failed Jobs และงานที่รอ, Sales เห็นงานของตัวเองเป็น `CANCELLED`), frontend tsc + build ผ่าน | `e4e9180` | Backend ส่ง `CANCELLED` ตรง ๆ, หน้า Monitor แสดงป้าย "ยกเลิกแล้ว" ไม่อยู่ในแท็บ Failed Jobs และไม่นับในตัวเลขแท็บ (รวม Document Queue) โหมด mock ยกเลิกงานเป็น `CANCELLED` เหมือนกัน แก้ `API_CONTRACT.md` และ `DB_SCHEMA.md` แล้ว ยังไม่ได้ตรวจหน้าเว็บด้วยตา (ไม่มี test อัตโนมัติของ Frontend) |
| สำรองฐานข้อมูล `PASS_AI_SO_DEV` (full backup) | ⏳ | `BACKUP DATABASE ... WITH COPY_ONLY, CHECKSUM` สำเร็จ (2026-12-24) ขนาด 13.8 MB บันทึกใน `msdb` เป็น type D, copy-only, มี checksum ไฟล์อยู่บนดิสก์จริง `RESTORE VERIFYONLY` รันไม่ได้: `CREATE DATABASE permission denied in database 'master'` (account dev เป็นแค่ db_owner) | — | รอผู้ใช้รัน `RESTORE VERIFYONLY` ใน SSMS ไฟล์อยู่ในโฟลเดอร์ Backup เริ่มต้นของ SQL Server บนเครื่องนี้ นอก repo ไม่ commit ไฟล์ backup (ดูข้อค้าง OC-13) |
| BE-6 Claude API (อ่านเอกสารจริง) | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D3: API key, งบต่อเดือน, ผลพิจารณา PDPA |
| BE-7 SAP Master Data + Customer/Item Mapping | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D2: Service Layer URL, Company DB ทดสอบ, user integration (ใช้ Mock SAP ไปก่อนได้) |
| BE-8 Business Validation + SO Review API | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D6: กรอก `backend/docs/BUSINESS_RULES.md` |
| BE-9 Human Approval + approvalEnabled + Settings + Audit Log | ⏳ | — | — | ยังไม่เริ่ม |
| BE-10 SAP Posting Worker + Duplicate Prevention + SO History + Dashboard | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D2 และ UDF `U_PASS_IntegrationId` จาก SAP Admin |
| BE-11 Security Hardening + Integration Test + Deployment | ⏳ | — | — | ยังไม่เริ่ม รอข้อ D5: เครื่อง Production, domain, HTTPS certificate, ผู้ดูแล backup รวมงานเขียน test อัตโนมัติของ Frontend เส้นทางหลัก Login → Upload → Review → Approve → SO History (เดิมคือข้อค้าง OC-5) |

## ข้อค้างที่ไม่ขวางงาน

| # | เรื่อง | รายละเอียด | ทำเมื่อ |
|---|---|---|---|
| OC-1 | Vitest ล้มทุกไฟล์พร้อมกันเป็นบางช่วง (OI-1) | `TypeError: Cannot read properties of undefined (reading 'config')` ที่ `describe(...)` เป็นปัญหาใน Vitest 5.1.2 ยัง reproduce ตามสั่งไม่ได้ เจอแล้วรันใหม่ และอย่ารัน `npm test` ซ้อนกับ run อื่น 2026-12-22 ล้ม 2 รอบติดโดยไม่มี run ซ้อน แก้ได้ด้วย `npx vitest run --no-cache` (สงสัย cache ใน `node_modules/.vitest-cache`) **2026-12-23 พบสาเหตุ:** ล้มทุกครั้งเมื่อ current directory ขึ้นต้นด้วยอักษรไดรฟ์ตัวเล็ก (`c:\Web\...`) และผ่านทุกครั้งเมื่อเป็น `C:\Web\...` (ทดสอบไฟล์เดียวกันสลับกัน) Vitest โหลดตัวเองสองชุดเพราะ path ไม่ตรงกัน วิธีเลี่ยง: `cd C:\Web\pass-mcp-server\backend` (ตัวใหญ่) ก่อนรัน `npm test` รายละเอียดใน `ARCHITECTURE.md` ข้อ 8.1 | อัปเกรด Vitest หรือก่อน BE-11 (ทางแก้ถาวร: ให้ script บังคับ cwd เป็นตัวใหญ่) |
| OC-2 | Rate limit login เก็บในหน่วยความจำ (OI-2) | restart แล้วตัวนับหาย ใช้หลาย instance ไม่ได้ | BE-11 ถ้า deploy หลาย instance |
| OC-3 | แยก account migration กับแอป | Dev ใช้ `pass_ai_dev` (db_owner) ทั้งสองงาน Production ห้ามทำแบบนี้ (`ARCHITECTURE.md` ข้อ 9.1) | BE-11 |
| OC-4 | ให้ระบบเชื่อ certificate ของ SQL Server จริง | Dev ตั้ง `DB_TRUST_SERVER_CERTIFICATE=true` (`ARCHITECTURE.md` ข้อ 9.2) | BE-11 |
| OC-6 | Settings ที่บันทึกได้แต่ยังไม่มีผล | ภาษา, เขตเวลา, อีเมล (`PROGRESS.md` ข้อ 4) | BE-9 (ระยะเวลา retry มีผลแล้วใน BE-5 worker ใช้ `retry.retryIntervalSec`) |
| OC-8 | `DocumentFiles` ยังอยู่บน filegroup PRIMARY | DB_SCHEMA แนะนำ filegroup แยก `FG_FILES` เพื่อ backup/ย้าย disk ได้ ต้องเพิ่มไฟล์ข้อมูลบน disk ของ Server จึงไม่ทำใน migration 0006 | BE-11 ร่วมกับผู้ดูแล SQL Server |
| OC-9 | อัปโหลดใช้หน่วยความจำของ API | Multer memoryStorage รับไฟล์ละไม่เกิน 20 MB และหน้าเว็บส่งทุกไฟล์พร้อมกัน ปริมาณ 100 ไฟล์/วันรับได้ ถ้าใช้หลายคนพร้อมกันมากให้จำกัดจำนวนอัปโหลดพร้อมกัน | BE-11 |
| OC-12 | PDF ที่พิมพ์จาก Edge/Chrome ดึงข้อความไทยไม่ครบ | พบตอนทำสคริปต์ไฟล์ทดสอบ (2026-12-24): PDF จาก browser ไม่ใส่ ToUnicode ให้วรรณยุกต์ที่ซ้อนบนสระบน pdf-parse จึงได้ `\u0000`/ช่องว่างแทน (เช่น "ชิ้น" → "ชิ น", "ใบสั่งซื้อ" → "ใบสั งซื อ") และ "ำ" ออกมาเป็น "ํ"+"า" ("จำกัด" → "จํากัด") ลองทุกฟอนต์ไทยในเครื่องได้ผลเหมือนกัน เอกสารลูกค้าจริงที่ทำจาก browser จะเจอแบบเดียวกัน ชุดไฟล์ทดสอบเลี่ยงแล้วด้วยการเขียน PDF เอง | BE-6 (ให้ Claude อ่านแบบภาพ/เอกสารเมื่อข้อความไทยเสีย) และ BE-7 (แปลง "ํา" เป็น "ำ" ก่อนจับคู่ชื่อลูกค้า/สินค้า) |
| OC-13 | ยังไม่ได้ตรวจไฟล์ backup `PASS_AI_SO_DEV` ด้วย `RESTORE VERIFYONLY` | account dev (`db_owner`) ไม่มีสิทธิ์ `CREATE DATABASE` ที่ `master` จึงรัน `RESTORE VERIFYONLY`/`HEADERONLY` ไม่ได้ ตัว backup สำเร็จและมี checksum แล้ว ให้ผู้ใช้รันใน SSMS ด้วย account ที่มีสิทธิ์ (เช่น Windows admin) | ผู้ใช้รันเองเมื่อสะดวก |
