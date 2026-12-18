/** ค่าอ้างอิง SAP Business One (Mock) */
export const VAT_GROUPS: { code: string; name: string; rate: number }[] = [
  { code: 'S07', name: 'Output VAT 7%', rate: 0.07 },
  { code: 'S00', name: 'Output VAT 0% (Exempt)', rate: 0 },
];

export const WAREHOUSES: { code: string; name: string }[] = [
  { code: 'WH01', name: 'คลังสินค้าหลัก' },
  { code: 'WH02', name: 'คลังวัสดุไฟฟ้า/ประปา' },
  { code: 'WH03', name: 'คลังบรรจุภัณฑ์' },
  { code: 'WH04', name: 'คลังเคมีภัณฑ์/ความปลอดภัย' },
];

export const PAYMENT_TERMS = ['Cash', 'Net 15', 'Net 30', 'Net 45', 'Net 60'];

export const CURRENCIES = ['THB', 'USD'];

export const UOMS = ['PCS', 'BOX', 'ROLL', 'GAL', 'BTL', 'JOB', 'SET', 'KG'];
