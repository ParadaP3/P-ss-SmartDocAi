import type { Customer } from '@/types';

/** ลูกค้าจำลอง — ไม่ใช่ข้อมูลลูกค้าจริง */
export const seedCustomers: Customer[] = [
  { id: 'CUS-01', cardCode: 'C10001', cardName: 'บริษัท ตัวอย่างอุตสาหกรรม จำกัด', taxId: '0105500000011', branch: 'สำนักงานใหญ่', address: '99/1 ถนนสมมติ แขวงทดสอบ เขตตัวอย่าง กรุงเทพฯ 10000', paymentTerms: 'Net 30', currency: 'THB' },
  { id: 'CUS-02', cardCode: 'C10002', cardName: 'บริษัท สยามเดโม่ เทรดดิ้ง จำกัด', taxId: '0105500000022', branch: 'สำนักงานใหญ่', address: '12 หมู่ 3 ตำบลจำลอง อำเภอเมือง นนทบุรี 11000', paymentTerms: 'Net 45', currency: 'THB' },
  { id: 'CUS-03', cardCode: 'C10003', cardName: 'Demo Retail Co., Ltd.', taxId: '0105500000033', branch: '00001', address: '88 Mock Road, Sample District, Chonburi 20000', paymentTerms: 'Net 30', currency: 'THB' },
  { id: 'CUS-04', cardCode: 'C10004', cardName: 'บริษัท ทดลองค้าส่ง จำกัด', taxId: '0105500000044', branch: 'สำนักงานใหญ่', address: '5/5 ซอยตัวอย่าง ถนนทดลอง เชียงใหม่ 50000', paymentTerms: 'Net 60', currency: 'THB' },
  { id: 'CUS-05', cardCode: 'C10005', cardName: 'Sample Foods Industry Co., Ltd.', taxId: '0105500000055', branch: 'สำนักงานใหญ่', address: '200 Example Park, Samut Prakan 10270', paymentTerms: 'Net 30', currency: 'THB' },
  { id: 'CUS-06', cardCode: 'C10006', cardName: 'บริษัท เอ็กแซมเปิล เอ็นจิเนียริ่ง จำกัด', taxId: '0105500000066', branch: '00002', address: '77 นิคมอุตสาหกรรมสมมติ ระยอง 21000', paymentTerms: 'Net 45', currency: 'THB' },
  { id: 'CUS-07', cardCode: 'C10007', cardName: 'Mockup Hardware Co., Ltd.', taxId: '0105500000077', branch: 'สำนักงานใหญ่', address: '1 Test Avenue, Pathum Thani 12000', paymentTerms: 'Net 30', currency: 'THB' },
  { id: 'CUS-08', cardCode: 'C10008', cardName: 'บริษัท จำลองเคมีภัณฑ์ จำกัด', taxId: '0105500000088', branch: 'สำนักงานใหญ่', address: '45 ถนนเดโม่ อำเภอเมือง ขอนแก่น 40000', paymentTerms: 'Net 30', currency: 'THB' },
  { id: 'CUS-09', cardCode: 'C10009', cardName: 'Placeholder Packaging Co., Ltd.', taxId: '0105500000099', branch: '00003', address: '300 Dummy Street, Ayutthaya 13000', paymentTerms: 'Net 60', currency: 'THB' },
  { id: 'CUS-10', cardCode: 'C10010', cardName: 'บริษัท ตัวอย่างการแพทย์ จำกัด', taxId: '0105500000100', branch: 'สำนักงานใหญ่', address: '10 ถนนทดสอบระบบ สงขลา 90000', paymentTerms: 'Net 30', currency: 'THB' },
];
