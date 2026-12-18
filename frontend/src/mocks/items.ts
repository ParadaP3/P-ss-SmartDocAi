import type { Item } from '@/types';

/** สินค้าจำลอง (SAP Item Master Data) */
export const seedItems: Item[] = [
  { id: 'ITM-01', itemCode: 'FG-1001', itemName: 'สกรูสแตนเลส M6 x 20 mm', uom: 'BOX', defaultWarehouse: 'WH01', unitPrice: 350, vatGroup: 'S07' },
  { id: 'ITM-02', itemCode: 'FG-1002', itemName: 'น็อตหกเหลี่ยม M6', uom: 'BOX', defaultWarehouse: 'WH01', unitPrice: 180, vatGroup: 'S07' },
  { id: 'ITM-03', itemCode: 'FG-1003', itemName: 'แหวนรองสปริง M6', uom: 'BOX', defaultWarehouse: 'WH01', unitPrice: 95, vatGroup: 'S07' },
  { id: 'ITM-04', itemCode: 'FG-2001', itemName: 'ท่อ PVC 1/2 นิ้ว ยาว 4 ม.', uom: 'PCS', defaultWarehouse: 'WH02', unitPrice: 62, vatGroup: 'S07' },
  { id: 'ITM-05', itemCode: 'FG-2002', itemName: 'ข้อต่อตรง PVC 1/2 นิ้ว', uom: 'PCS', defaultWarehouse: 'WH02', unitPrice: 8.5, vatGroup: 'S07' },
  { id: 'ITM-06', itemCode: 'FG-3001', itemName: 'สายไฟ THW 2.5 sq.mm. (100 ม.)', uom: 'ROLL', defaultWarehouse: 'WH02', unitPrice: 1450, vatGroup: 'S07' },
  { id: 'ITM-07', itemCode: 'FG-3002', itemName: 'เบรกเกอร์ 2P 32A', uom: 'PCS', defaultWarehouse: 'WH02', unitPrice: 420, vatGroup: 'S07' },
  { id: 'ITM-08', itemCode: 'PK-4001', itemName: 'กล่องกระดาษลูกฟูก 5 ชั้น ขนาด A', uom: 'PCS', defaultWarehouse: 'WH03', unitPrice: 24, vatGroup: 'S07' },
  { id: 'ITM-09', itemCode: 'PK-4002', itemName: 'เทปกาว OPP 2 นิ้ว', uom: 'ROLL', defaultWarehouse: 'WH03', unitPrice: 28, vatGroup: 'S07' },
  { id: 'ITM-10', itemCode: 'PK-4003', itemName: 'ฟิล์มยืดพันพาเลท 50 cm', uom: 'ROLL', defaultWarehouse: 'WH03', unitPrice: 210, vatGroup: 'S07' },
  { id: 'ITM-11', itemCode: 'CH-5001', itemName: 'น้ำยาทำความสะอาดอเนกประสงค์ 5 ลิตร', uom: 'GAL', defaultWarehouse: 'WH04', unitPrice: 320, vatGroup: 'S07' },
  { id: 'ITM-12', itemCode: 'CH-5002', itemName: 'แอลกอฮอล์ 70% 1 ลิตร', uom: 'BTL', defaultWarehouse: 'WH04', unitPrice: 115, vatGroup: 'S07' },
  { id: 'ITM-13', itemCode: 'SF-6001', itemName: 'ถุงมือไนไตรล์ (100 ชิ้น)', uom: 'BOX', defaultWarehouse: 'WH04', unitPrice: 260, vatGroup: 'S07' },
  { id: 'ITM-14', itemCode: 'SF-6002', itemName: 'หน้ากากอนามัย 3 ชั้น (50 ชิ้น)', uom: 'BOX', defaultWarehouse: 'WH04', unitPrice: 85, vatGroup: 'S07' },
  { id: 'ITM-15', itemCode: 'SV-9001', itemName: 'ค่าบริการขนส่ง', uom: 'JOB', defaultWarehouse: 'WH01', unitPrice: 500, vatGroup: 'S07' },
];
