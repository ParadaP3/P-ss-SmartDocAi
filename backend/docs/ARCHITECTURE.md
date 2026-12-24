# Architecture และผลวิเคราะห์ BE-1

> สถานะ: อนุมัติแล้ว 2026-12-21 BE-2 เป็นต้นไปใช้ไฟล์นี้เป็นโครง
> เอกสารคู่กัน: [API_CONTRACT.md](API_CONTRACT.md), [DB_SCHEMA.md](DB_SCHEMA.md), [STATE_MACHINE.md](STATE_MACHINE.md), [BUSINESS_RULES.md](BUSINESS_RULES.md)

## 1. สถานะ workspace ที่ตรวจพบ

| เรื่อง | ผล |
|---|---|
| Node.js / npm | 20.19.6 / 10.8.2 **Node 20 หมดอายุ support ตั้งแต่ 2026-04-30** ขณะที่ GitHub Actions ใช้ Node 22 |
| Frontend | React 19.3.1, Vite 7.3.8, TypeScript 5.9.3, antd 6.7.4 ครบ 13 หน้าจอ ยังไม่มี automated test |
| Backend | ยังไม่มีโค้ด มีเฉพาะ `backend/docs/` |
| เครื่องมือ | มี Docker, `sqlcmd` ไม่มี Tesseract |
| `node_modules/` ที่ root | เหลือจาก MCP Server เดิม (ไม่อยู่ใน git) PROJECT_CONTEXT ข้อ 14 บอกว่าลบแล้ว |
| `public/login.html`, `login.css` ที่ root | อยู่ใน git แต่ PROJECT_CONTEXT ไม่ได้กล่าวถึง และ frontend ไม่ได้ใช้ ควรถามเจ้าของก่อนลบ |
| `PROJECT_CONTEXT.md` | มีการแก้ที่ยังไม่ commit ซึ่งมีชื่อเครื่อง SAP และชื่อ Company DB ตรวจว่า repo เป็น public หรือไม่ก่อน commit |

ไม่ได้ทดสอบเชื่อมต่อ SQL Server หรือ SAP ใน BE-1 ข้อมูลสองระบบนี้มาจาก PROJECT_CONTEXT ข้อ 16

## 2. ส่วนของ Frontend ที่นำกลับมาใช้ได้

| ส่วน | ใช้อย่างไรใน Backend |
|---|---|
| `src/types/*.ts` | ต้นแบบของ DTO เขียนเป็น Zod schema แล้วเทียบกับ type เดิมด้วย type test |
| `utils/so-validation.ts` | กฎ 8 หัวข้อ ย้ายตรรกะและข้อความมาใช้ได้ เปลี่ยน VAT/คลังตายตัวเป็นข้อมูลจาก SAP cache |
| `utils/so-calc.ts` | สูตรคำนวณ เขียนใหม่ด้วย decimal.js แล้วใช้ค่าเดิมเป็น test case |
| `utils/so-diff.ts` | เปรียบเทียบก่อน/หลังแก้ ใช้กับ DocumentVersions และ Audit |
| `utils/mapping.ts` | กติกา normalize ชื่อและรหัส |
| `mocks/workflow.ts` | พฤติกรรมอ้างอิงของ retry, posting, verify และข้อความ Audit/Notification |
| `mocks/customers.ts`, `items.ts` | ข้อมูลของ MockSapGateway |
| `public/samples/*.pdf` | ไฟล์ทดสอบ upload และ extraction (เป็นเอกสารจำลอง ใช้วัดความแม่นของ AI ไม่ได้) |

คัดลอกมาไว้ใน `backend/` ไม่ import ข้ามโฟลเดอร์ เพื่อให้ build และ deploy แยกกันได้

## 3. โครงสร้างโฟลเดอร์ที่เสนอ

```
backend/
├── docs/                      เอกสารชุดนี้
├── database/
│   ├── migrations/            0001_users_roles.sql, 0002_...
│   └── seeds/                 roles, settings, ผู้ใช้ dev
├── src/
│   ├── server.ts              เริ่ม API
│   ├── worker.ts              เริ่ม worker (แยก process)
│   ├── app.ts                 สร้าง Express app (test ใช้ตัวนี้)
│   ├── config/                env.ts (Zod), logger.ts, db.ts
│   ├── domain/                ไม่ผูกกับ Express หรือ SQL
│   │   ├── documentStatus.ts  state machine
│   │   ├── money.ts           decimal.js
│   │   ├── validation/        กฎ 8 หัวข้อ
│   │   └── permissions.ts     role → permission
│   ├── routes/                path + middleware + controller
│   ├── controllers/           แปลง HTTP ↔ service
│   ├── services/              transaction และ workflow
│   ├── repositories/          SQL ทั้งหมดอยู่ที่นี่
│   ├── validators/            Zod ของ request
│   ├── middlewares/           authenticate, authorize, upload, rateLimit, errorHandler, requestId
│   ├── integrations/
│   │   ├── ai/                AiExtractionProvider, MockAiProvider, ClaudeAiProvider
│   │   ├── sap/               SapGateway, MockSapGateway, ServiceLayerGateway
│   │   └── pdf/               pdf-parse
│   ├── workers/               processingWorker, postingWorker, sapSyncWorker, jobRunner
│   ├── openapi/
│   ├── types/
│   └── utils/
├── scripts/                   migrate.ts, seed.ts
├── tests/
│   ├── unit/
│   └── integration/           ใช้ Database ทดสอบแยก
├── .env.example
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

ต่างจาก PROJECT_CONTEXT ข้อ 14 สามจุด: `domain/` ให้ API และ worker ใช้กฎชุดเดียวกัน, `integrations/` แยก mock กับของจริง, `worker.ts` เป็นคนละ process เพื่อไม่ให้งาน PDF ทำให้ API ช้า

## 4. Package

ตรวจจาก npm registry วันที่ 2026-12-21 **ใช้ Node 24 LTS** (support ถึง 2028-04-30, อนุมัติแล้ว) ให้ติดตั้งก่อนเริ่ม BE-2 และใช้คอลัมน์ Node 24
`helmet`, `file-type`, `vitest` และ `tedious` รุ่นล่าสุดใช้กับ Node 20 ไม่ได้แล้ว คอลัมน์ Node 20 เก็บไว้อ้างอิงเท่านั้น

| Package | Node 20.19.6 (ที่ติดตั้ง) | Node 24 (ใช้) | ใช้ทำ | Phase |
|---|---|---|---|---|
| express | 5.3.0 | 5.3.0 | API | BE-2 |
| mssql | 12.8.9 | 12.8.9 | SQL Server | BE-2 |
| **tedious** (ผ่าน mssql) | **19.2.2** ล็อกด้วย `overrides` | 20.x (มากับ mssql) | driver | BE-2 |
| zod | 4.6.7 | 4.6.7 | env, request, ผล AI | BE-2 |
| dotenv | 18.0.10 | 18.0.10 | `.env` | BE-2 |
| pino / pino-http | 10.4.0 / 11.0.0 | เหมือนกัน | log | BE-2 |
| **helmet** | **8.3.1** | 9.0.0 | security headers | BE-2 |
| cors | 2.8.6 | 2.8.6 | CORS | BE-2 |
| swagger-ui-express | 5.0.1 | 5.0.1 | `/api/docs` เฉพาะ dev | BE-2 |
| @asteasolutions/zod-to-openapi | 9.3.0 | 9.3.0 | OpenAPI จาก Zod | BE-2 |
| argon2 | 0.45.3 | 0.45.3 | hash รหัสผ่าน | BE-3 |
| express-rate-limit | 8.7.6 | 8.7.6 | จำกัดการ login | BE-3 |
| multer | 2.5.0 | 2.5.0 | upload | BE-4 |
| **file-type** | **21.3.4** | 22.4.0 | ตรวจ signature | BE-4 |
| pdf-parse | 2.4.5 | 2.4.5 | ข้อความจาก PDF | BE-5 |
| @anthropic-ai/sdk | 1.23.0 | 1.23.0 | Claude API (ตรวจรุ่นอีกครั้งใน BE-6) | BE-6 |
| decimal.js | 10.6.0 | 10.6.0 | คำนวณเงิน | BE-8 |

| Dev package | Node 20.19.6 | Node 24 |
|---|---|---|
| typescript | 5.9.3 (ตรงกับ frontend) | 5.9.3 |
| tsx | 4.23.16 | 4.23.16 |
| **vitest** | **4.1.12** | 5.1.2 |
| supertest / @types/supertest | 7.3.2 / 7.2.1 | เหมือนกัน |
| pino-pretty | 13.2.0 | 13.2.0 |
| @types/node | 20.19.43 | 24.19.5 |
| @types/express, mssql, multer, cors, swagger-ui-express | 5.0.6, 12.3.2, 2.3.0, 2.8.19, 4.1.8 | เหมือนกัน |

- ไม่ใช้ library ของ JWT เพราะเลือก session ใน DB แล้ว token สุ่มด้วย `crypto.randomBytes(32)`
- เรียก SAP ด้วย `fetch` ของ Node และให้เชื่อ certificate ผ่าน `NODE_EXTRA_CA_CERTS` ไม่ต้องลง `undici` ห้ามใช้ `NODE_TLS_REJECT_UNAUTHORIZED=0`
- ถ้า login SQL Server ด้วย Windows Authentication แบบ integrated ต้องเพิ่ม `msnodesqlv8` จึงแนะนำ SQL Login เฉพาะของแอป
- ยังไม่ได้ลอง `npm install` จริง ให้ยืนยันใน BE-2

## 5. การปรับแผน BE-2 ถึง BE-11

ลำดับ phase เดิมใช้ได้ ปรับตามนี้:

| Phase | ปรับ | เหตุผล |
|---|---|---|
| BE-2 | อัปเกรดเป็น Node 24 ก่อนเริ่ม และตั้ง GitHub Actions เป็น 24 | ข้อ 4 |
| BE-3 | ใช้ session ใน DB (`UserSessions`) แทน JWT ใน BACKEND_PHASES | ข้อ 7.1 |
| BE-3 | ทำแบบย่อก่อน: `GET /settings` (อ่านค่า seed), `GET /notifications` (คืน `[]`), `GET /dashboard` (คืนค่า 0) | `VITE_USE_MOCK_DATA` เป็นสวิตช์เดียวทั้งเว็บ เมื่อปิด mock ทุกหน้าเรียกสามตัวนี้ทันทีหลัง login ตัวเต็มยังอยู่ใน BE-9 และ BE-10 |
| BE-4 | เพิ่ม `GET /customers` แบบคืน `[]` | หน้า Documents ใช้เป็นตัวกรอง ส่วนหน้า Upload กดไม่ได้จนกว่า `/settings` จะตอบ |
| BE-3, BE-4 | เพิ่มงานแก้ Frontend กลาง: interceptor ของ error/401 และ `invalidateQueries` | [API_CONTRACT.md](API_CONTRACT.md) ข้อ 5 |
| BE-7 | ย้าย migration ของ SalesOrderHeader/Lines มาจาก BE-8 | mapping step ต้องเขียน SO |
| BE-10 | เพิ่ม `POST /review/:id/reopen` | เอกสารที่ SAP ปฏิเสธเพราะข้อมูลผิดไม่มีทางแก้ |

BE-7 ใช้ SAP Test DB ได้เลยเพราะผู้ใช้ยืนยันแล้วว่า login และอ่าน Items ได้ **phase ถัดไป: BE-2** หลังติดตั้ง Node 24

## 6. ความเสี่ยง

| # | ความเสี่ยง | ผลกระทบ | วิธีลด |
|---|---|---|---|
| K1 | สร้าง SO ซ้ำเมื่อ SAP timeout | สูง | บันทึกแถว `SENDING` ก่อนส่ง, `POSTING_UNKNOWN` ไม่ retry เอง, UDF IntegrationId (Q-11) |
| K2 | รหัสคลังและ VAT ตายตัวใน Frontend | สูง ใช้กับ SAP จริงแล้ว Submit ไม่ได้ | แก้ใน BE-7/BE-8 ก่อนทดสอบกับข้อมูลจริง |
| K3 | หน้า Settings ให้ Admin เปลี่ยน URL และ Company DB ของ SAP ได้ | สูง เปลี่ยนไป Production หรือส่งรหัส SAP ไปเครื่องอื่นได้ | อ่านจาก `.env` เท่านั้น หน้าเว็บแสดงอย่างเดียว (Q-5) |
| K4 | Admin อนุมัติได้ตามค่าเริ่มต้นของ Frontend ขัดกับ PROJECT_CONTEXT ข้อ 10 | สูง ด้านการควบคุมภายใน | ตัดสินแล้วว่าไม่ให้ Backend ตอบ 403 และแก้หน้าเว็บใน BE-9 เหลือช่องทางใน Q-14 |
| K5 | Node 20 หมด support | กลาง ไม่มี security patch | อัปเกรดเป็น Node 24 ก่อน BE-2 |
| K6 | SQL Server 2019 RTM ไม่ได้ลง CU | กลาง ขาดการแก้บั๊กและช่องโหว่หลายปี | ลง CU ล่าสุดก่อนใช้จริง ต้องประสานผู้ดูแลเพราะต้อง restart |
| K7 | token เก็บใน localStorage | กลาง ถูกขโมยได้ถ้ามี XSS | อายุสั้น, ยกเลิกได้ฝั่ง Server, CSP |
| K8 | ส่งเอกสารลูกค้าให้ AI ภายนอก | สูง ด้าน PDPA | ใช้ Mock AI จนได้ข้อสรุป (Q-13) |
| K9 | `ReviewData.context` ส่งข้อมูลทั้งระบบ | กลาง ช้าและเปิดเผยเกินสิทธิ์ | ส่งเฉพาะที่เกี่ยวข้อง |
| K10 | ไฟล์ใน SQL Server ทำให้ backup ใหญ่ขึ้น | กลาง | filegroup แยก, เก็บ 5 ปี (ประมาณการใน DB_SCHEMA ข้อ 11) |
| K11 | กฎในเว็บกับ Backend เขียนสองชุด | กลาง ผลไม่ตรงกัน | Backend เป็นหลัก และใช้ชุด test case เดียวกัน |
| K12 | หน้าเว็บบน GitHub Pages เรียก Backend ภายในไม่ได้อย่างปลอดภัย | กลาง | ใช้ Pages เป็น demo เท่านั้น (Q-10) |

## 7. การตัดสินใจ

### 7.1 ตัดสินแล้ว (2026-12-21)

| รหัส | เรื่อง | ผล |
|---|---|---|
| Q-1 | token | Session ใน DB (`UserSessions`) เก็บเฉพาะ hash ไม่ใช้ JWT ค่าเริ่มต้น: ไม่ใช้งาน 60 นาทีหมดอายุ, Remember Me ไม่เกิน 12 ชั่วโมง |
| Q-2 | สิทธิ์อนุมัติ | เฉพาะ APPROVER, Admin ไม่มีสิทธิ์, ห้ามอนุมัติงานตัวเอง |
| Q-3 | ขอบเขตของ Sales | เห็นเฉพาะเอกสารที่ตัวเองอัปโหลด และ SO ของเอกสารนั้น |
| Q-6 | ชื่อ Database | `PASS_AI_SO_DEV` (Test และ Production กำหนดภายหลัง) |
| Q-7 | ไฟล์ที่เคยถูก Reject | อัปโหลดซ้ำได้ แต่ต้องเตือน |
| Q-8 | ปริมาณและระยะเก็บ | ประมาณ 100 ไฟล์/วัน เก็บ 5 ปี |
| Q-9 | Node.js | 24 LTS |

### 7.2 ยังต้องตัดสินใจ

| รหัส | คำถาม | ข้อเสนอ | ต้องตอบก่อน |
|---|---|---|---|
| Q-4 | Reviewer ใช้ Processing Monitor และ Approver ดู Audit Log ได้ไหม | **Processing Monitor: Admin เท่านั้น** (ผู้ใช้ตัดสินใหม่ 2026-12-24 ตาม BACKEND_PHASES แก้ทั้ง Backend `processing.view`, เมนูและ route guard ของ Frontend และโหมด mock) Reviewer ใช้ปุ่ม Retry ในหน้า Documents แทน ยืนยันผล `POSTING_UNKNOWN` เป็นของ Admin คนเดียว · Audit Log: Approver ดูได้ตามที่ Frontend ทำไว้ | BE-5 |
| Q-5 | ให้แก้ค่า SAP และ AI ผ่านหน้า Settings ไหม | ไม่ให้ แสดงอย่างเดียว ค่าจริงอยู่ใน `.env` | BE-9 |
| Q-10 | หน้าเว็บที่ใช้จริงอยู่ที่ไหน | เสิร์ฟจากเครื่องภายในเดียวกับ Backend ใช้ `base: '/'` ส่วน GitHub Pages เก็บไว้เป็น demo | BE-11 |
| Q-11 | SAP: user เฉพาะของ PASS, CA certificate, UDF `U_PASS_IntegrationId` บน ORDR, ใช้ `/b1s/v1` หรือ `v2` | ขอ SAP Admin เตรียม ใช้ `v1` ที่ทดสอบแล้วไปก่อน | BE-7, BE-10 |
| Q-12 | "AI Extraction Accuracy" บน Dashboard วัดอย่างไร | % ของ field ที่ Reviewer ไม่ได้แก้หลัง AI อ่าน | BE-10 |
| Q-13 | งบ Claude API, ผล PDPA และต้องใช้ OCR แยกไหม | รอผล PDPA ส่วน OCR ไม่ลง Tesseract ให้ AI อ่านเอกสารสแกนโดยตรง | BE-6 |
| Q-14 | Admin กด Confirm & Post ได้ไหม | ไม่ได้ ให้เฉพาะ REVIEWER เพราะ Admin เป็นคนปิด Approval ได้เอง ถ้ากด Confirm & Post ได้ด้วยก็เท่ากับอนุมัติเอง | BE-9 |

กฎธุรกิจ (D6) กรอกใน [BUSINESS_RULES.md](BUSINESS_RULES.md) ก่อน BE-8

## 8. ผล BE-2 (2026-12-22)

| เรื่อง | ผล |
|---|---|
| Database | `PASS_AI_SO_DEV` บน SQL Server 2019 Standard (15.0.2000.5), collation `Thai_CI_AS` ตรงกับ Server |
| Migration | 0001–0004 รันแล้ว รัน `migrate` และ `seed` ซ้ำไม่ error และข้อมูลไม่ซ้ำ |
| Seed | Roles 4 ตัว, SystemSettings 15 ค่า, `approval.approvalEnabled = true` |
| READ_COMMITTED_SNAPSHOT | ON (เปิดโดย `npm run migrate` ต้องไม่มี connection อื่นเปิด DB อยู่ ไม่ใช้ `ROLLBACK IMMEDIATE`) |
| AuditLogs | UPDATE/DELETE ถูก trigger กัน (ทดสอบใน transaction แล้ว rollback) |
| สิทธิ์ข้าม Database | `HAS_DBACCESS('SAP_COMPANY_TEST_DB') = 0` สำหรับ `pass_ai_dev` |
| `GET /api/health` | 200 กับ DB จริง |
| กันแตะ Database อื่น | `migrate`/`seed` รันเฉพาะ DB ที่ชื่อขึ้นต้นด้วย `PASS_AI_SO` และตรวจ `DB_NAME()` หลังต่อแล้ว |

## 8.1 ผล BE-3 (2026-12-22)

| เรื่อง | ผล |
|---|---|
| Migration | 0005 (`UserSessions`) รันกับ `PASS_AI_SO_DEV` แล้ว |
| Seed ผู้ใช้ dev | `sales` / `reviewer` / `approver` / `admin` (USR-01 ถึง 04) รหัสผ่านจาก `SEED_*_PASSWORD` ใน `.env` |
| Seed ซ้ำ | ไม่สร้างผู้ใช้ซ้ำ และ**ไม่ทับรหัสผ่านของผู้ใช้ที่มีอยู่แล้ว** (ตั้งให้เฉพาะผู้ใช้ที่ยังไม่มีรหัสผ่าน) ทดสอบโดยเปลี่ยนรหัส reviewer ผ่าน API → seed → รหัสใหม่ยังใช้ได้ รหัสจาก `.env` ใช้ไม่ได้ |
| ตรวจกับ API จริง | login ครบ 4 role, รหัสผิด/ไม่มีผู้ใช้ = 401 `INVALID_CREDENTIALS`, logout แล้ว token เดิม = 401 `SESSION_EXPIRED`, SALES `GET /users` = 403, `approverRoles = ["APPROVER"]` (ADMIN ไม่มี `so.approve` ยังไม่มี route SO จึงตรวจผ่าน settings และ unit test) |
| Rate limit login | เกิน 20 ครั้ง / 15 นาที / IP ได้ 429 `RATE_LIMITED` ตามที่ตั้ง (ตัวนับอยู่ในหน่วยความจำ restart server แล้วเริ่มนับใหม่) |
| Test | 72 test ผ่าน 3 รอบติดกัน (รวม DB test 13 ข้อที่ rollback ทุกข้อ) |
| Vitest ล้มเป็นพัก ๆ (แก้แล้ว) | `afterAll` ของ DB test เคยนับ `AuditLogs` ทั้งตาราง ถ้ามีโปรแกรมอื่นเขียน DB ระหว่างรัน (เช่น `npm run dev` มีคน login) จะล้มทั้งที่ test ไม่มีข้อมูลค้าง เปลี่ยนเป็นนับเฉพาะแถว `zz_test_` และตั้ง `LOCK_TIMEOUT 5000` ให้ล้มเร็วเมื่อมี lock ค้าง (เช่น transaction เปิดค้างใน SSMS) |

### ข้อค้าง BE-3

| # | เรื่อง | รายละเอียด | ทำเมื่อ |
|---|---|---|---|
| OI-1 | Vitest ล้มทุกไฟล์พร้อมกันเป็นบางช่วง | `TypeError: Cannot read properties of undefined (reading 'config')` ที่บรรทัด `describe(...)` ก่อน test ใด ๆ จะรัน เกิดใน Vitest 5.1.2 เอง (ไฟล์ test ได้ instance ของ `vitest` คนละตัวกับที่ runner เตรียมไว้) ไม่ใช่ test ของเรา เกิดเป็นช่วง ๆ: ตอนรัน 2 process พร้อมกันช่วงหนึ่งล้มทุกรอบ แต่ช่วงอื่นรันพร้อมกันก็ผ่าน และรันเดี่ยวผ่าน 50+ รอบ ยัง reproduce ตามสั่งไม่ได้ สันนิษฐานว่าเกี่ยวกับเครื่องมีภาระสูงหรือ Vitest หลาย process ทับกัน ระหว่างนี้: อย่ารัน `npm test` ซ้อนกับ `test:watch` หรือ run อื่น ถ้าเจอให้รันใหม่ **2026-12-22 (BE-4)**: ล้ม 2 รอบติดกันโดยไม่มี run อื่นซ้อน รันไฟล์เดียวผ่าน แล้ว `vitest run --no-cache` ผ่านทั้งหมด หลังจากนั้น `npm test` ปกติก็ผ่าน สันนิษฐานว่าเกี่ยวกับ cache ใน `node_modules/.vitest-cache` ที่ค้างจากก่อนเพิ่มไฟล์ test ใหม่ ถ้าเจออีกให้ลอง `npx vitest run --no-cache` ก่อน **2026-12-23 (BE-4.1) พบสาเหตุ:** ขึ้นกับตัวอักษรไดรฟ์ของ current directory รันไฟล์เดียวกันจาก `c:\Web\pass-mcp-server\backend` (ตัวเล็ก) ล้มทุกครั้ง แม้ใส่ `--no-cache` แต่จาก `C:\Web\...` (ตัวใหญ่) ผ่านทุกครั้ง Vitest จึงโหลดตัวเองสองชุดตาม path ที่ต่างกันแค่ตัวอักษรไดรฟ์ ช่วงที่ "บางครั้งผ่าน" คือช่วงที่ terminal เปิดด้วย `C:` วิธีเลี่ยง: `cd C:\Web\pass-mcp-server\backend` ก่อน `npm test` | ก่อน BE-11 หรือเมื่ออัปเกรด Vitest: ลองรุ่นใหม่ / `pool: 'threads'` แล้ววัดซ้ำ |
| OI-2 | Rate limit login เก็บในหน่วยความจำ | รันหลาย instance หรือ restart แล้วตัวนับหาย | BE-11 ถ้า deploy หลาย instance |

## 8.2 BE-4 (2026-12-22 รัน migration 0006 กับ PASS_AI_SO_DEV แล้ว)

| เรื่อง | สิ่งที่ทำ |
|---|---|
| Migration | `0006_documents.sql`: Documents, DocumentFiles (varbinary(max)), ProcessingQueue, FK `AuditLogs.DocumentId` และ `UQ_Documents_Sha256 WHERE Status <> 'REJECTED'` รันกับ `PASS_AI_SO_DEV` แล้ว 2026-12-22 (ผู้ใช้อนุมัติ) |
| เก็บไฟล์ | Multer `memoryStorage` → `DocumentFiles` ใน transaction เดียวกับ Documents + ProcessingQueue + Audit ไม่มีการเขียนไฟล์ลง disk |
| ตรวจไฟล์ | `domain/uploadPolicy.ts`: นามสกุล, MIME จาก client, signature (`%PDF-` ต้นไฟล์, `FF D8 FF`, PNG 8 byte), ขนาด ≤ 20 MB และไม่เกินค่าใน Settings, ชื่อไฟล์ตัด path/อักขระควบคุม/อักขระกลับทิศทาง, SHA256 คำนวณที่ Server |
| ไฟล์ซ้ำ | ซ้ำกับเอกสารที่ยังมีผล = 409 `DUPLICATE_FILE` + Audit `UPLOAD`/`FAILED` ซ้ำเฉพาะกับ `REJECTED` = 201 พร้อมคำเตือนใน `message` + Audit `WARNING` อัปโหลดพร้อมกันสองคนถูกกันด้วย unique index |
| สิทธิ์ Sales | permission ใหม่ `documents.viewAll` (R, P, A) ไม่มี = เห็นเฉพาะที่ตัวเองอัปโหลด กรองใน SQL ทุก endpoint ผ่าน `documentScope()` รวม `/file` และ `/retry` ไม่มีสิทธิ์ = 404 เหมือนไม่มีเอกสาร `by-hash` และ 409 ไฟล์ซ้ำ ส่งเฉพาะเลขเอกสารกับสถานะ ถ้าเป็นของคนอื่น ไม่มีชื่อไฟล์ ผู้อัปโหลด หรือลูกค้า (ตาม API_CONTRACT) |
| ส่งไฟล์ | `GET /documents/:id/file` อ่าน DB ทีละ 1 MB (`SUBSTRING`) แล้ว stream ออก, `Content-Disposition` แบบ RFC 6266 รองรับชื่อไทย, `Cache-Control: private, no-store`, Audit `DOWNLOAD` ทุกครั้ง (remark แยกเปิดดู/ดาวน์โหลด) |
| Retry | `RETRY_WAIT` = ให้งานทำทันที, `NEED_MAPPING` → `QUEUED` + งาน `MASTER_DATA_MAPPING`, `ERROR` → `QUEUED` ใช้แถวงานเดิมเมื่อ `Attempts < retry.maxRetryCount`, `POSTING_UNKNOWN` = 409 เสมอ ERROR จากการส่ง SAP ทำใน BE-10 |
| State machine | `domain/documentStatus.ts` ตาราง #1–#36 ทั้งหมด (ทำล่วงหน้าจากแผน BE-5) เปลี่ยนสถานะผ่าน `transitionDocumentStatus()` เท่านั้น |
| อื่น ๆ | `GET /customers` คืน `[]` (ตามข้อ 5), OpenAPI เพิ่ม path ของ BE-4 |

**ต่างจากแผน**
- ไม่ใช้ package `file-type` (ข้อ 4) ตรวจ signature เองเพราะรองรับแค่ 3 ชนิด โค้ดสั้นและ test ครบ ไม่ต้องเพิ่ม dependency
- ยังไม่แยก filegroup `FG_FILES` (DB_SCHEMA ข้อ 4) เพราะต้องเพิ่มไฟล์บน disk ของ Server ย้ายไป BE-11 (CHECKLIST OC-8)

**Frontend ที่แก้**: `services/http.ts` (อ่านข้อความ error จาก Blob), `services/document.service.ts` (`loadFileUrl`, `hasFile`, by-hash เลือกเอกสารที่ยังมีผลก่อน, timeout อัปโหลด 120 วินาที), `components/DocumentFileViewer.tsx` (ใหม่), `components/DocumentViewer.tsx` (ชื่อไฟล์ดาวน์โหลดของ blob URL), `components/FileUploader.tsx` (ไฟล์ซ้ำแบบเตือนแล้วอัปโหลดได้), หน้า Upload, Documents, SO Review, Approval Detail, Sales Order Modal (เปลี่ยนไปใช้ `DocumentFileViewer`) โหมด mock ทำงานแบบเดิม ยกเว้นไฟล์ซ้ำกับเอกสาร `REJECTED` อัปโหลดได้พร้อมคำเตือนตามกฎที่ตกลงไว้

**ผลตรวจ (2026-12-22 หลังรัน migration 0006)**
- typecheck + build ผ่าน, `npm test` 131/131 ผ่าน ไม่มีข้าม รวม DB test ของ BE-4 12 ข้อ (11 เดิม + test ใหม่ "by-hash และ 409 ของเอกสารคนอื่นไม่มีชื่อไฟล์ ผู้อัปโหลด ชื่อลูกค้า รหัสลูกค้า เลข PO") กับ `PASS_AI_SO_DEV`, frontend build ผ่าน
- ตรวจกับ API จริง (รัน Server แยกที่ port 3100) 13/13 ข้อผ่าน: Sales ขอ `/documents/:id`, `/file`, `/file?download=true` ของคนอื่น = 404, รายการของ Sales ไม่มีเอกสารคนอื่น, by-hash ของคนอื่นมีแค่ `id`/`status`, 409 ไม่มีชื่อไฟล์หรือผู้อัปโหลด, ไฟล์ 1.5 MB โหลดกลับมา SHA256 ตรงกับต้นฉบับ (ผ่านการอ่านทีละ 1 MB), ไฟล์ของ Sales เปิดแบบ inline SHA256 ตรง
- ข้อมูลที่ตรวจทิ้งไว้ใน DEV: ผู้ใช้ `zz_live_sales`, `zz_live_reviewer` (ปิดใช้งานแล้ว รหัสผ่านสุ่มไม่ได้เก็บ) และเอกสาร DOC-2026-0001, DOC-2026-0002

## 8.3 BE-4.1 ยกเลิกเอกสาร (2026-12-23 รัน migration 0007 กับ PASS_AI_SO_DEV แล้ว)

| เรื่อง | สิ่งที่ทำ |
|---|---|
| Migration | `0007_document_cancel.sql`: `CANCELLED` ใน Documents และ ProcessingQueue, คอลัมน์ `CancelReason`/`CancelledBy`/`CancelledAt` + `CK_Documents_Cancel`, `UQ_Documents_Sha256` ไม่นับ `REJECTED` และ `CANCELLED`, Audit action `CANCEL` รันแล้ว 2026-12-23 (ผู้ใช้อนุมัติ) |
| API | `POST /documents/:id/cancel` `{ reason }` permission `documents.cancel` (S, A) และ `documents.cancelAny` (A) กฎสถานะอยู่ใน `domain/documentStatus.ts` (#37) ขั้นตอนอยู่ใน `DocumentService.cancel` |
| Worker | `listPickableJobs` หยิบเฉพาะ `QUEUED`/`RETRY_WAIT` ที่เอกสารไม่ใช่ `CANCELLED` BE-5 ต้องใช้ฟังก์ชันนี้ |
| หน้าเว็บ | ปุ่มยกเลิก + หน้าต่างยืนยันพร้อมเหตุผลในหน้า Documents (แสดงเฉพาะ Sales และ Admin), ซ่อน `CANCELLED` จากรายการปกติ, หน้า Upload เตือนเมื่อไฟล์ซ้ำกับเอกสารที่ยกเลิก, โหมด mock ทำแบบเดียวกัน |
| Test | `npm test` 149/149 ไม่มีข้าม (DB test เอกสาร 20 ข้อ รวม 8 ข้อของ BE-4.1 รันกับ `PASS_AI_SO_DEV`) |
| ตรวจกับ API จริง | 46/46 ข้อผ่านกับ dev server port 3000 ผู้ใช้ทดสอบ `zz_apicheck_*` 5 คน (ทุก role) และเอกสารทดสอบ DOC-2026-0007 ถึง 0016: R/P = 403, Sales คนอื่น = 404, ไม่มีเหตุผล = 400, Sales ยกเลิก QUEUED ได้ / สถานะอื่น 409, Admin ยกเลิก PENDING_REVIEW และ PENDING_APPROVAL ได้ / APPROVED, POSTING, POSTING_UNKNOWN, COMPLETED, REJECTED และ ERROR ที่เคยอนุมัติ = 409, แถวและไฟล์อยู่ครบ (SHA256 ตรง), งานในคิว CANCELLED, Audit ครบ, อัปโหลดไฟล์เดิมซ้ำได้ (2 แถว SHA256 เดียวกัน) และครั้งต่อไป 409 |
| เก็บกวาด | ผู้ใช้ทดสอบถูกปิดบัญชี (INACTIVE) และ logout แล้ว เอกสารทดสอบลบไม่ได้ (AuditLogs อ้างถึง) จึงเปลี่ยนทุกตัวเป็น `CANCELLED` พร้อม Audit `CANCEL` โดย `system` |

## 8.4 BE-5 Processing Worker + PDF + Mock AI (2026-12-24 รัน migration 0008 กับ PASS_AI_SO_DEV แล้ว)

| เรื่อง | สิ่งที่ทำ |
|---|---|
| Migration | `0008_extractions_joblogs.sql`: `DocumentExtractions` (ผลดิบ, ผลที่ผ่าน Zod, Provider, SourceKind, เวลา) และ `JobLogs` ไม่แก้ตารางเดิม รันแล้ว 2026-12-24 (ผู้ใช้อนุมัติ) วิธีย้อนกลับเขียนไว้หัวไฟล์ |
| Worker | `npm run worker` แยก process (`src/worker.ts`, `workers/processingWorker.ts`) หยิบงานด้วย `UPDATE ... OUTPUT` บน CTE `WITH (UPDLOCK, READPAST, ROWLOCK)` นับ `Attempts` ทุกครั้งที่หยิบ, ต่ออายุ lock ทุก 1/3 ของ `WORKER_LEASE_SECONDS`, timeout ต่องาน, ไม่มีงานรอ `WORKER_POLL_INTERVAL_MS` (ไม่เรียก AI) |
| ขั้นตอน | QUEUED/RETRY_WAIT → PROCESSING → อ่าน PDF (`pdf-parse`, ตัวอักษรน้อยกว่า `PDF_MIN_TEXT_CHARS` = SCANNED, รูป = IMAGE) → `AiExtractionProvider` → `parseExtraction()` (Zod ใน `domain/extraction.ts` ใช้ต่อใน BE-6) ผ่าน = EXTRACTED → NEED_MAPPING (ยังไม่มีระบบจับคู่จนถึง BE-7), ไม่ผ่าน = NEED_REVIEW |
| Retry | error ชั่วคราว → RETRY_WAIT รอ `retry.retryIntervalSec × 2^(ครั้ง-1)` (เพดาน 1 วัน) จนครบ `retry.maxRetryCount` แล้ว FAILED/ERROR, error ถาวร → ERROR ทันที ข้อความ error ที่ไม่รู้จักไม่ส่งรายละเอียดภายในให้ผู้ใช้ (ข้อค้าง OC-6 เรื่อง retry interval มีผลแล้ว) |
| กู้งานค้าง | งาน RUNNING ที่ lock หมดอายุ: ยังไม่ครบ = กลับ QUEUED (#13) และใช้ผล AI เดิมถ้ามี, ครบแล้ว = FAILED/ERROR ไม่วนไม่จบ worker ที่ช้าจนถูกกู้ไปแล้วบันทึกผลไม่ได้ (LOST_LOCK) |
| เอกสารถูกยกเลิก | หยิบเฉพาะเอกสารที่ไม่ใช่ CANCELLED ก่อนเขียนผลทุกครั้ง lock เอกสาร → lock งาน (ลำดับเดียวกับ `DocumentService.cancel`) ตรวจ CANCELLED / RUNNING / LockedBy แล้วเขียนผลใน transaction เดียวกัน ถ้ายกเลิกแล้วทิ้งผล ไม่บันทึก DocumentExtractions เขียนเฉพาะ JobLog |
| Mock AI | `MockAiProvider` ดึงค่าจากข้อความ PDF ด้วย regex (ไม่แต่งค่า) ไม่มีข้อความ = ค่าข้อความทุกค่ามีคำว่า MOCK ตัวเลขเป็น null, ความมั่นใจไม่เกิน 60, Provider = `MOCK` (BE-6 ค้นจาก `IX_DocumentExtractions_Provider`) ชื่อไฟล์ `mock-invalid` / `mock-error` / `mock-fatal` ใช้ลองบนเว็บ, `MOCK_AI_DELAY_MS` จำลอง AI ช้า (production ห้ามตั้ง) |
| API | `GET /processing/jobs` (ไม่ระบุ documentId = Admin, ระบุ = ทุก role ที่เห็นเอกสาร, `SAP_POSTING` คืน [] จนถึง BE-10), `POST /processing/jobs/:id/retry` (Admin, กฎเดียวกับ Retry หน้า Documents) |
| สิทธิ์ | ผู้ใช้ตัดสิน 2026-12-24: Processing Monitor เฉพาะ Admin (`processing.view`, Q-4) Frontend แก้ `constants/routes.ts` (เมนู + route guard + Permission Matrix), Dashboard ของ Reviewer ลิงก์งานที่ error ไปหน้า Documents, โหมด mock ตรวจสิทธิ์ใน `processing.service.ts` |
| Test | `vitest.config.ts` แยก project `unit` กับ `db` และให้ DB test รันทีละไฟล์ (สองไฟล์ที่ถือ transaction พร้อมกันทำให้ UPDATE รอ lock จน `LOCK_TIMEOUT`) worker ใน test ใช้ scope เอกสารของตัวเองและนาฬิกาปี 9000 worker จริงจึงไม่เห็นงานของ test, test สอง worker พร้อมกัน commit จริง (ผู้ใช้ `zz_test_wk_c_*`) แล้วลบใน afterAll เสมอ |

**ผลตรวจ (2026-12-24 หลังรัน migration 0008)**
- typecheck + build ผ่าน, `npm test` 184/184 ไม่มีข้าม (รันซ้ำตอน worker จริงเปิดอยู่ก็ผ่าน และ worker จริงไม่หยิบงานของ test), ไม่มีข้อมูล `zz_test_` ค้าง, frontend build ผ่าน
- worker จริงกับ `PASS_AI_SO_DEV`: เอกสาร QUEUED 5 รายการ (DOC-2026-0001, 0002, 0003, 0006, 0017) เป็น NEED_MAPPING ทั้งหมด เอกสาร CANCELLED 12 รายการไม่เปลี่ยนทุกค่า
- ปิด worker แบบบังคับขณะ DOC-2026-0002 เป็น RUNNING (`MOCK_AI_DELAY_MS=20000`, lease 20 วินาที) แล้วเปิดใหม่: กู้กลับเข้าคิวและทำต่อจนเสร็จ (Attempts 2, ผลอ่าน 1 รายการ)
- ตรวจกับ API และหน้าเว็บจริง (Chrome headless, ผู้ใช้ `zz_apicheck_*` เปิดชั่วคราวด้วยรหัสสุ่มแล้วปิดกลับ) 19/19 ผ่าน: S/R/P เรียก list และ retry ของ Monitor = 403, Reviewer ระบุ documentId = 200, Reviewer/Approver/Sales พิมพ์ URL `/admin/processing` ตรง ๆ ได้หน้า 403 และไม่เห็นเมนู, Admin เห็นหน้าและเมนู, ไม่มี JavaScript error

## 9. งานที่ต้องทำก่อน Production (BE-11)

### 9.1 แยก account ที่รัน migration ออกจาก account ของแอป

Dev ใช้ `pass_ai_dev` ซึ่งเป็น **db_owner** ทั้งรัน migration และรันแอป ใน Test/Production **ห้ามทำแบบนี้**

| Account | ใช้ทำ | สิทธิ์ |
|---|---|---|
| migration (เช่น `pass_ai_migrator`) | `npm run migrate`, `npm run seed` ตอน deploy เท่านั้น ไม่อยู่ใน `.env` ของแอปที่รันประจำ | db_owner ของ Database PASS เท่านั้น |
| แอป (เช่น `pass_ai_app`) | API และ worker | **ห้ามเป็น db_owner** ให้เฉพาะ SELECT/INSERT/UPDATE/DELETE ในตารางที่ใช้ (หรือ db_datareader + db_datawriter), DENY UPDATE, DELETE บน `AuditLogs`, ไม่มีสิทธิ์ DDL, `ALTER DATABASE`, `VIEW SERVER STATE` และไม่มี user ใน Database อื่น (รวม SAP Company DB) |

เหตุผล: ถ้าแอปถูกเจาะ (เช่น SQL injection ที่หลุดรอด) account ที่ไม่ใช่ db_owner จะลบตาราง ปิด trigger ของ AuditLogs หรือแก้ schema ไม่ได้
ต้องแก้ `scripts/lib/dbScript.ts` ให้ migrate/seed อ่าน credential ชุดแยก (เช่น `MIGRATION_DB_USER`/`MIGRATION_DB_PASSWORD`) และให้ API ตรวจตอนเริ่มว่าไม่ได้เป็น db_owner ใน production

### 9.2 ให้ระบบเชื่อ certificate ของ SQL Server จริง

Dev ตั้ง `DB_TRUST_SERVER_CERTIFICATE=true` เพราะ SQL Server ใช้ certificate แบบ self-signed (ยังเข้ารหัสแต่ไม่ตรวจว่าเป็นเครื่องจริง) Production ระบบไม่ยอมเริ่มถ้าตั้งค่านี้ ก่อนขึ้น Production ต้อง:
1. ออก certificate ให้ SQL Server จาก CA ขององค์กร (ชื่อใน certificate ตรงกับชื่อเครื่องที่ใช้ใน `DB_SERVER`) หรืออย่างน้อย export certificate ปัจจุบัน
2. ตั้งใน SQL Server Configuration Manager แล้ว restart service (ประสานผู้ดูแล เพราะมี SAP อยู่บน Server เดียวกัน)
3. ให้เครื่อง Backend เชื่อ CA: import เข้า Trusted Root ของ Windows แล้วรัน Node ด้วย `--use-system-ca` หรือชี้ไฟล์ CA ด้วย `NODE_EXTRA_CA_CERTS`
4. ตั้ง `DB_TRUST_SERVER_CERTIFICATE=false` และทดสอบ `npm run migrate:status` กับ `GET /api/health`
ห้ามใช้ `NODE_TLS_REJECT_UNAUTHORIZED=0`

## 10. สิ่งที่แก้ใน PROJECT_CONTEXT.md แล้ว (2026-12-21)

- ข้อ 7: ชื่อ Database และตารางที่เพิ่ม (UserSessions, MappingHistory, JobLogs, Notifications, NotificationReadState, NumberCounters, SchemaMigrations, ตาราง Sap*)
- ข้อ 9: แทนที่ร่างด้วยลิงก์ไป API_CONTRACT.md
- ข้อ 2, 10, 11: session ใน DB, สิทธิ์ตาม Q-2 และ Q-3, กฎไฟล์ที่เคยถูก Reject
- ข้อ 14: เพิ่ม `backend/docs/` และแก้ข้อความเรื่อง `node_modules` ที่ root
- ข้อ 15, 16: Frontend Phase 5 เสร็จแล้ว, Roadmap 02 เสร็จ, ตัดหัวข้อ SQL Server และ SAP ที่ตรวจแล้วออก
