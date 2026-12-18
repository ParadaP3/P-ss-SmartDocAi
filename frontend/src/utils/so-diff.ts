import type { SalesOrder, SOHeader, SOLine } from '@/types';

export interface FieldChange {
  fieldName: string;
  oldValue: string;
  newValue: string;
}

const HEADER_FIELDS: (keyof SOHeader)[] = [
  'CardCode', 'CardName', 'NumAtCard', 'DocDate', 'DocDueDate', 'TaxDate', 'DocCurrency', 'PaymentTerms', 'Branch', 'ShipToAddress', 'Comments',
];
const LINE_FIELDS: (keyof SOLine)[] = [
  'CustomerItemCode', 'ItemCode', 'ItemDescription', 'Quantity', 'UoM', 'WarehouseCode', 'UnitPrice', 'GrossPrice', 'DiscountPercent', 'VatGroup',
];

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** เปรียบเทียบ SO ก่อน/หลังแก้ไข สำหรับบันทึก Audit Log ราย field */
export const diffSalesOrder = (before: SalesOrder, after: SalesOrder): FieldChange[] => {
  const changes: FieldChange[] = [];
  HEADER_FIELDS.forEach((f) => {
    if (str(before.header[f]) !== str(after.header[f])) changes.push({ fieldName: f, oldValue: str(before.header[f]), newValue: str(after.header[f]) });
  });
  if (before.priceMode !== after.priceMode) changes.push({ fieldName: 'PriceMode', oldValue: before.priceMode, newValue: after.priceMode });

  const beforeLines = new Map(before.lines.map((l) => [l.LineNum, l]));
  const afterLines = new Map(after.lines.map((l) => [l.LineNum, l]));
  after.lines.forEach((l) => {
    const old = beforeLines.get(l.LineNum);
    if (!old) {
      changes.push({ fieldName: `Line ${l.LineNum}`, oldValue: '', newValue: `เพิ่มรายการ ${l.ItemCode || '-'} x ${l.Quantity}` });
      return;
    }
    LINE_FIELDS.forEach((f) => {
      if (str(old[f]) !== str(l[f])) changes.push({ fieldName: `Line ${l.LineNum} ${f}`, oldValue: str(old[f]), newValue: str(l[f]) });
    });
  });
  before.lines.forEach((l) => {
    if (!afterLines.has(l.LineNum)) changes.push({ fieldName: `Line ${l.LineNum}`, oldValue: `${l.ItemCode || '-'} x ${l.Quantity}`, newValue: 'ลบรายการ' });
  });
  return changes;
};
