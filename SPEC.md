# PASS AI Sales Order Integration — SPEC

> **หมายเหตุสำหรับ Claude:** ไฟล์นี้คือ Spec ฉบับเต็มของทั้งโปรเจกต์ ให้ทำ **เฉพาะ Phase ที่ถูกสั่ง** ตาม `PHASES.md` เท่านั้น
> ห้ามสร้างหน้าจอหรือฟีเจอร์ของ Phase อื่นล่วงหน้า (ยกเว้นโครงสร้างพื้นฐานที่ Phase นั้นต้องใช้)
> ทุก Phase ต้องรัน `npm run build` ผ่านโดยไม่มี TypeScript Error ก่อนสรุปงาน

คุณคือ Senior Frontend Developer, UI/UX Designer และ SAP Business One Integration Specialist ที่มีประสบการณ์พัฒนา Enterprise Web Application

ให้สร้างเว็บไซต์ PASS AI Sales Order Integration โดยตรวจสอบโครงสร้าง Project ปัจจุบันก่อนเริ่มพัฒนา และลงมือสร้างไฟล์และเขียนโค้ดจริงภายใน Workspace

## 1. Project Objective

สร้างเว็บไซต์สำหรับนำเข้าเอกสาร Purchase Order (PO) ของลูกค้า ให้ AI อ่านข้อมูลจาก PDF หรือรูปภาพ แปลงเป็นข้อมูล Sales Order ตรวจสอบความถูกต้อง และให้พนักงานอนุมัติก่อนส่งข้อมูลเข้า SAP Business One ผ่าน Service Layer

ระบบจะใช้ Microsoft SQL Server สำหรับจัดเก็บไฟล์ PDF ต้นฉบับด้วย VARBINARY(MAX) รวมถึงข้อมูลเอกสาร สถานะ และประวัติการทำงาน

ในขั้นตอนนี้ให้พัฒนาเฉพาะ Frontend ด้วย Mock Data ก่อน

## 2. Technology Stack

- React
- Vite
- TypeScript
- Ant Design
- React Router
- TanStack Query
- Axios
- PDF.js หรือ React-PDF
- Recharts
- Day.js
- Lucide Icons

เลือก Package Version ที่เข้ากันได้กับ Node.js และ Environment ปัจจุบัน

## 3. UI/UX Design Requirements

ออกแบบเว็บไซต์ในรูปแบบ Modern Enterprise ERP Application

- Professional, Modern, Clean และ Minimal
- ใช้สี Navy Blue, White และ Light Gray เป็นสีหลัก
- ใช้สีเขียวสำหรับสถานะสำเร็จ
- ใช้สีส้มสำหรับสถานะรอตรวจสอบ
- ใช้สีแดงสำหรับ Error
- ใช้ Font ที่รองรับภาษาไทยและภาษาอังกฤษ เช่น Noto Sans Thai
- มี Sidebar ที่สามารถย่อและขยายได้
- มี Header, Breadcrumb, Notification และ User Profile
- รองรับ Desktop, Laptop, Tablet และ Mobile
- เน้น Desktop สำหรับหน้าตรวจสอบเอกสาร
- มี Loading, Empty State, Error State และ Confirmation Dialog
- ใช้ Component และ Design System ร่วมกันทุกหน้าจอ
- ไม่ใช้ Emoji แทน UI Icon
- รองรับข้อความภาษาไทยและภาษาอังกฤษ
- ใช้ภาษาไทยเป็นภาษาหลัก โดยคงชื่อ Field ของ SAP เป็นภาษาอังกฤษ

## 4. Application Layout

สร้าง Sidebar แบ่งเป็น 3 กลุ่ม

**WORKSPACE**
- Dashboard
- Upload Document
- Documents
- SO Review
- Approval Center
- Sales Order History

**MASTER DATA**
- Customer Mapping
- Item Mapping

**ADMINISTRATION**
- Processing Monitor
- Audit Log
- User Management
- Settings

ส่วน Header ประกอบด้วย Breadcrumb, Notification, User Profile และ Logout

## 5. Screen Requirements

### SCREEN 01 — Login

สร้างหน้าจอเข้าสู่ระบบ ประกอบด้วย
- PASS Logo หรือ Text Logo
- Username
- Password
- Show/Hide Password
- Remember Me
- Sign In
- Validation Message

สร้างระบบ Mock Login สำหรับทดลอง Role ต่าง ๆ โดยระบุให้ชัดเจนว่าเป็นระบบจำลอง ไม่ใช่ Production Authentication

### SCREEN 02 — Dashboard

แสดงภาพรวมการทำงานของระบบ

Summary Cards:
- Total Documents
- Processing
- Pending Review
- Pending Approval
- Completed
- Error

Charts:
- Daily Document Processing
- Document Status Distribution
- AI Extraction Accuracy (Mock)
- Monthly Sales Order Created
- Average Processing Time

เพิ่มเติม:
- Recent Documents
- Recent Sales Orders
- Pending Tasks
- System Status
- Date Range Filter
- Quick Action: Upload Document

Summary Cards สามารถคลิกเพื่อเปิดหน้ารายการเอกสารตามสถานะได้

### SCREEN 03 — Upload Document

สร้างหน้าจออัปโหลดเอกสาร
- Drag & Drop Upload
- Select Files
- Multiple File Upload
- รองรับ PDF, JPG, JPEG และ PNG
- จำกัดขนาดไฟล์ 20 MB ต่อไฟล์
- แสดง File Name, File Type และ File Size
- File Preview
- Upload Progress
- ตรวจสอบไฟล์ซ้ำด้วย SHA256 สำหรับไฟล์ที่เลือกและข้อมูลจำลอง
- Remove File
- Cancel Upload
- Start Upload

เมื่อ Upload สำเร็จในระบบจำลอง ให้สร้างรายการเอกสารและแสดงในหน้า Documents โดยมีสถานะ NEW หรือ QUEUED

### SCREEN 04 — Documents

สร้าง Data Table สำหรับจัดการเอกสารทั้งหมด

Columns:
- Document ID
- File Name
- Customer PO
- Customer Name
- File Size
- Uploaded By
- Upload Date
- Document Status
- Processing Time
- Action

Features:
- Search
- Date Range Filter
- Customer Filter
- Status Filter
- Sorting
- Pagination
- Refresh
- View Document
- Review Document
- Retry Processing ตามสถานะที่อนุญาต
- Export Excel หรือ CSV

ใช้ Status Tag ที่มีสีสอดคล้องกันทุกหน้าจอ

### SCREEN 05 — SO Review

หน้าจอนี้เป็นหน้าจอสำคัญที่สุดของระบบ

ออกแบบเป็น Split Screen Layout โดยแบ่งพื้นที่ประมาณ 45:55 และสามารถปรับขนาด Panel ได้

**Left Panel: Original Document**
- PDF Viewer
- Image Viewer
- Page Navigation
- Zoom In / Zoom Out
- Rotate
- Fit Width
- Full Screen
- Download Original Document

**Right Panel: Sales Order Information**

ส่วน SO Header:
- CardCode
- CardName
- NumAtCard
- DocDate
- DocDueDate
- TaxDate
- DocCurrency
- Payment Terms
- Branch
- Ship To Address
- Comments

ส่วน SO Lines เป็น Editable Table:
- Line No.
- Customer Item Code
- ItemCode
- ItemDescription
- Quantity
- UoM
- WarehouseCode
- UnitPrice
- GrossPrice
- DiscountPercent
- VatGroup
- LineTotal
- Action

รองรับการเพิ่ม ลบ และแก้ไขรายการสินค้า

แยก Price Mode ระหว่างราคาก่อน VAT และราคารวม VAT โดยไม่ให้คำนวณภาษีซ้ำ

ส่วน Document Summary:
- Subtotal
- Discount
- Net Amount
- VAT Amount
- Grand Total
- Original Document Total
- Difference Amount

ส่วน Validation:
- Customer Mapping
- Item Mapping
- Quantity Validation
- Price Validation
- Warehouse Validation
- VAT Validation
- Document Total Validation
- Duplicate PO Validation

แสดงผลเป็น PASS, WARNING และ ERROR

Field ที่ AI อ่านไม่มั่นใจหรือ Mapping ไม่สำเร็จ ให้แสดง Highlight เพื่อให้พนักงานตรวจสอบ

Buttons:
- Save Draft
- Validate
- Reset Changes
- Reject Document
- Submit for Approval

ห้าม Submit for Approval หากมี Validation Error

เมื่อปิด Approval (ดู "Approval On/Off" ใน SCREEN 06) ให้ปุ่ม Submit for Approval เปลี่ยนเป็น "Confirm & Post" พร้อม Confirmation Dialog ที่แจ้งว่าเอกสารจะถูกส่งเข้า Posting Queue ทันทีโดยไม่ผ่านผู้อนุมัติ ยังคงห้ามกดหากมี Validation Error

สร้างตัวอย่าง Mock Data ที่ AI อ่าน Quantity ผิด เพื่อให้สามารถทดลองแก้ไขข้อมูลและคำนวณยอดรวมใหม่ได้จริง

### SCREEN 06 — Approval Center

สร้างหน้าจอสำหรับผู้มีสิทธิ์อนุมัติ

แสดงรายการเอกสารที่มีสถานะ PENDING_APPROVAL

Columns:
- Document ID
- Customer PO
- Customer Name
- Document Total
- Submitted By
- Submitted Date
- Validation Status
- Action

เมื่อเปิดเอกสาร ให้แสดง PDF ต้นฉบับคู่กับข้อมูล SO ในรูปแบบ Read Only

แสดงประวัติการแก้ไขและผล Validation

Buttons:
- Approve
- Reject
- Return for Correction

มี Confirmation Dialog และช่องระบุเหตุผล

เมื่อ Approve สำเร็จ ให้เปลี่ยนสถานะเป็น APPROVED และเข้าสู่ Mock Posting Queue

ห้ามแก้ไขข้อมูล SO หลังอนุมัติโดยตรง หากต้องแก้ไขให้ส่งกลับไปตรวจสอบและอนุมัติใหม่

#### Approval On/Off

ระบบต้องเปิดหรือปิดขั้นตอน Approval ได้ด้วยค่า `approvalEnabled` (ค่าเริ่มต้น = เปิด) เก็บใน Shared Mock Store / LocalStorage เป็นค่าเดียวที่ทุกหน้าใช้ร่วมกัน

ผู้ที่เปลี่ยนค่าได้:
- เฉพาะ Role Admin
- สวิตช์อยู่ที่ Settings → Approval Rules (SCREEN 13) และมีสวิตช์ลัดที่หัวหน้า Approval Center สำหรับ Admin
- ทุกครั้งที่เปลี่ยน ต้องมี Confirmation Dialog ระบุเหตุผล และบันทึก Audit Log (ผู้เปลี่ยน, วันเวลา, ค่าเดิม → ค่าใหม่, เหตุผล)

เมื่อเปิด Approval (ค่าเริ่มต้น):
- ทำงานตาม Workflow ปกติ SO Review → PENDING_APPROVAL → Approval Center → APPROVED → Posting Queue

เมื่อปิด Approval:
- SO Review กด "Confirm & Post" แล้วเอกสารเปลี่ยนเป็น APPROVED และเข้า Mock Posting Queue ทันที ไม่ผ่าน PENDING_APPROVAL
- ยังต้องผ่าน Validation (ห้ามมี ERROR) และ Final Validation / Duplicate Check ก่อน Posting เหมือนเดิม
- บันทึก Approved By = "AUTO (Approval ปิด)" พร้อมผู้กด Confirm & Post, วันเวลา, Snapshot และ Audit Log action = AUTO_APPROVED
- Approval Center แสดงแถบแจ้งเตือนสีส้ม "ขณะนี้ปิดขั้นตอน Approval อยู่ เอกสารใหม่จะถูกส่งสร้าง SO โดยไม่ผ่านผู้อนุมัติ"
- Header ของทุกหน้าแสดง Tag "Approval: ปิด" ให้เห็นชัด
- Dashboard ซ่อนหรือเทาการ์ด Pending Approval พร้อมข้อความ "ปิด Approval อยู่"
- เอกสารที่ค้างสถานะ PENDING_APPROVAL ก่อนปิด ยังอยู่ใน Approval Center และต้องอนุมัติตามปกติ ห้ามอนุมัติอัตโนมัติย้อนหลัง

เมื่อเปิด Approval กลับมา:
- เอกสารที่ Submit หลังจากนั้นกลับไปเข้า PENDING_APPROVAL ตามปกติ
- เอกสารที่เข้า Posting Queue ไปแล้วระหว่างปิด ไม่ต้องย้อนกลับมาอนุมัติ

### SCREEN 07 — Sales Order History

แสดงประวัติ Sales Order ที่สร้างใน SAP สำเร็จ

Columns:
- SAP DocEntry
- SAP DocNum
- Customer PO
- CardCode
- CardName
- Document Date
- Delivery Date
- Total Amount
- Approved By
- Posted Date
- Status

Features:
- Search
- Filter
- View SO Detail
- View Original PDF
- View Approval History
- View Posting Result
- Filter ประเภทการอนุมัติ: Manual / Auto (Approval ปิด)

SO ที่สร้างระหว่างปิด Approval ให้แสดง Tag "อนุมัติอัตโนมัติ" ในคอลัมน์ Approved By
- Export Excel หรือ CSV

### SCREEN 08 — Customer Mapping

สร้างหน้าจอจัดการ Mapping ลูกค้าระหว่างเอกสาร PO กับ SAP Business Partner

Columns:
- Customer Name from Document
- Customer Tax ID
- SAP CardCode
- SAP CardName
- Mapping Status
- Updated By
- Updated Date

Features:
- Add Mapping
- Edit Mapping
- Search SAP Business Partner ด้วย Mock Data
- Activate / Deactivate Mapping
- Mapping History

### SCREEN 09 — Item Mapping

สร้างหน้าจอจัดการ Mapping สินค้าระหว่าง Customer Item Code กับ SAP ItemCode

Columns:
- Customer
- Customer Item Code
- Customer Item Description
- SAP ItemCode
- SAP ItemName
- UoM
- Conversion Factor
- Mapping Status
- Updated Date

Features:
- Add Mapping
- Edit Mapping
- Search SAP Item Master Data ด้วย Mock Data
- Filter by Customer
- Activate / Deactivate Mapping
- Mapping History

### SCREEN 10 — Processing Monitor

สร้างหน้าจอติดตาม Background Processing

แบ่งเป็น Tabs:
- Document Queue
- AI Processing
- SAP Posting Queue
- Failed Jobs

Columns:
- Job ID
- Document ID
- Job Type
- Status
- Retry Count
- Started At
- Completed At
- Error Message
- Action

Features:
- View Error Detail
- View Processing Log
- Retry Failed Job
- Refresh Status

กรณี SAP Posting Timeout หรือไม่ทราบผลลัพธ์ ให้แสดงสถานะ POSTING_UNKNOWN และห้าม Retry โดยตรงจนกว่าจะตรวจสอบผลการสร้าง SO

### SCREEN 11 — Audit Log

สร้างหน้าจอตรวจสอบประวัติการทำงาน

Columns:
- Date & Time
- Username
- Action
- Document ID
- Field Name
- Old Value
- New Value
- Result

รองรับ Search, Filter, Timeline และ Export

แสดงประวัติการอัปโหลด การอ่านเอกสาร การแก้ไข การอนุมัติ และการส่งข้อมูลเข้า SAP

### SCREEN 12 — User Management

สร้างหน้าจอจัดการผู้ใช้งาน

Columns:
- Username
- Full Name
- Email
- Department
- Role
- Status
- Last Login

Roles:
- Sales
- Reviewer
- Approver
- Admin

Features:
- Add User
- Edit User
- Assign Role
- Activate / Deactivate User
- Permission Matrix

จำลองการแสดงเมนูและปุ่มตาม Role โดยไม่ถือว่าเป็นระบบรักษาความปลอดภัยจริง

### SCREEN 13 — Settings

แบ่งเป็น Tabs:
- General Settings
- SAP Connection
- AI Configuration
- Document Settings
- Approval Rules
- Retry Policy
- Notification Settings

Fields:
- SAP Service Layer URL
- Company Database
- AI Provider
- AI Model
- Default Warehouse
- Default VAT Group
- Maximum File Size
- Allowed File Types
- Maximum Retry Count
- Approval Configuration

Tab Approval Rules:
- Enable Approval (สวิตช์ เปิด/ปิด, ค่าเริ่มต้น = เปิด) ใช้ค่า `approvalEnabled` เดียวกับ SCREEN 06
- แสดงผู้เปลี่ยนค่าล่าสุดและวันเวลา
- เปลี่ยนค่าได้เฉพาะ Admin ต้องยืนยันพร้อมเหตุผลและบันทึก Audit Log

ใช้ค่าจำลองทั้งหมด ห้ามใส่ Credential จริง และให้แสดง Secret Fields แบบ Masked

## 6. Document Status

รองรับสถานะต่อไปนี้:

- NEW
- QUEUED
- PROCESSING
- EXTRACTED
- NEED_MAPPING
- MAPPED
- VALIDATED
- PENDING_REVIEW
- NEED_REVIEW
- PENDING_APPROVAL
- APPROVED
- POSTING
- POSTING_UNKNOWN
- COMPLETED
- DUPLICATE
- REJECTED
- RETRY_WAIT
- ERROR

สร้าง Reusable StatusBadge Component และกำหนดสีสถานะจากส่วนกลาง

## 7. Application Workflow

```
Login
→ Dashboard
→ Upload Document
→ Documents
→ AI Processing
→ SAP Master Data Mapping
→ Business Validation
→ SO Review
→ Submit for Approval
→ Approval Center
→ Approve
→ Posting Queue
→ Final Validation
→ SAP Sales Order Created
→ Sales Order History
```

- กรณี Validation ไม่ผ่าน ให้กลับไปแก้ไขใน SO Review
- กรณี Approver ส่งกลับแก้ไข ให้กลับไป SO Review และต้องอนุมัติใหม่
- กรณี Reject ให้เปลี่ยนสถานะเป็น REJECTED พร้อมเหตุผล
- กรณี Processing Error ให้แสดงใน Processing Monitor
- กรณีปิด Approval: SO Review → Confirm & Post → APPROVED (อนุมัติอัตโนมัติ) → Posting Queue โดยข้าม Approval Center

ทุกขั้นตอนต้องเชื่อมโยง Mock Data ร่วมกัน ไม่ใช่แสดงข้อมูลแยกกันในแต่ละหน้า

## 8. Reusable Components

สร้าง Component ที่สามารถนำกลับมาใช้ได้ เช่น

- AppLayout
- Sidebar
- Header
- PageHeader
- DataTable
- StatusBadge
- SummaryCard
- SearchFilter
- FileUploader
- DocumentViewer
- SalesOrderForm
- EditableItemTable
- ValidationPanel
- ApprovalDialog
- ConfirmDialog
- AuditTimeline
- LoadingState
- EmptyState
- ErrorState

## 9. Project Structure

สร้าง Frontend แยกจาก MCP Server เดิม โดยใช้โครงสร้างประมาณนี้

```
frontend/
├── public/
├── src/
│   ├── assets/
│   ├── components/
│   ├── layouts/
│   ├── pages/
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── documents/
│   │   ├── review/
│   │   ├── approval/
│   │   ├── sales-orders/
│   │   ├── mapping/
│   │   └── administration/
│   ├── routes/
│   ├── services/
│   ├── hooks/
│   ├── contexts/
│   ├── types/
│   ├── constants/
│   ├── utils/
│   ├── mocks/
│   ├── styles/
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── vite.config.ts
└── tsconfig.json
```

สามารถปรับโครงสร้างให้เหมาะสมกับ Project จริงได้ แต่ต้องอธิบายเหตุผล

## 10. Mock Data Requirements

สร้างข้อมูลจำลองที่มีความสัมพันธ์กันอย่างน้อยดังนี้

- Documents 30 รายการ
- Customers 10 รายการ
- Items 30 รายการ
- Sales Orders 15 รายการ
- Pending Approvals 5 รายการ
- Failed Jobs 3 รายการ
- Users 5 รายการ
- Audit Logs 20 รายการ
- ตัวอย่าง PDF ที่ไม่มีข้อมูลลูกค้าจริง

สร้าง Shared Mock Data Store เพื่อให้การเปลี่ยนสถานะและแก้ไขข้อมูลส่งผลต่อทุกหน้าจอ

รองรับการเก็บข้อมูลจำลองขนาดเล็กใน LocalStorage เพื่อให้ทดลองใช้งานต่อหลัง Refresh ได้ โดยไม่เก็บ Credential หรือไฟล์ PDF จริงใน LocalStorage

## 11. API Integration Preparation

แยก Service Layer สำหรับเตรียมเชื่อม Backend ในอนาคต

- auth.service.ts
- document.service.ts
- review.service.ts
- approval.service.ts
- sales-order.service.ts
- customer.service.ts
- item.service.ts
- processing.service.ts
- audit.service.ts
- user.service.ts
- settings.service.ts

สร้าง TypeScript Interfaces สำหรับ Request และ Response

เตรียม Environment Variable:

```
VITE_API_BASE_URL=http://localhost:3000/api
VITE_USE_MOCK_DATA=true
```

ห้ามใส่ Secret Key หรือ Database Credentials ใน VITE Environment Variables

## 12. Security Requirements

- ห้ามเชื่อมต่อ SQL Server โดยตรงจาก Frontend
- ห้ามเรียก SAP Service Layer โดยตรงจาก Frontend
- ห้ามเก็บ Password หรือ API Secret ใน Frontend
- ห้ามสร้าง Sales Order จริง
- ห้ามใช้ข้อมูลลูกค้าจริงในการทดสอบ
- ห้ามแก้ไขหรือลบ MCP Server เดิมโดยไม่ได้รับอนุญาต
- ระบบ Production ต้องตรวจสอบ Authentication, Authorization, Validation และ Approval ที่ Backend อีกครั้ง

## 13. Development Instructions

ดำเนินการตามลำดับดังนี้ (แบ่งทำตาม Phase ใน `PHASES.md`)

1. ตรวจสอบ Project และ Environment ปัจจุบัน
2. ตรวจสอบ Package Compatibility
3. วางแผน Architecture และ Folder Structure
4. สร้าง React + Vite + TypeScript Project
5. ติดตั้ง Dependencies ที่จำเป็น
6. สร้าง Design System และ Application Layout
7. สร้าง Routing และ Mock Authentication
8. สร้าง Shared Mock Data
9. สร้างหน้าจอทั้งหมด 13 หน้าจอ
10. เชื่อม Workflow ระหว่างหน้าจอ
11. ทดสอบ Responsive Layout
12. ทดสอบ Upload, Review, Approval และ Mock Posting
13. ตรวจสอบ TypeScript Error และ Console Error
14. รัน Build และแก้ไข Error
15. สร้าง README.md อธิบายวิธีติดตั้งและใช้งาน
16. สรุปผลการพัฒนาและคำสั่งสำหรับเปิดเว็บไซต์

หากงานมีขนาดใหญ่ ให้แบ่งเป็น Phase และใช้ Task List เพื่อติดตามความคืบหน้า

ให้ลงมือสร้างเว็บไซต์จริง ไม่ใช่เพียงอธิบายแนวทางหรือแสดงตัวอย่างโค้ดในแชต

ปุ่มและหน้าจอหลักต้องสามารถทดลองใช้งานได้จริงด้วย Mock Data

หากต้องตัดสินใจเกี่ยวกับ UI ให้เลือกแนวทางที่เหมาะสมกับ Enterprise ERP Application

หากพบความเสี่ยงต่อ Project เดิม ให้หยุดและขออนุมัติก่อนดำเนินการ

อธิบายความคืบหน้าและสรุปผลทั้งหมดเป็นภาษาไทย
