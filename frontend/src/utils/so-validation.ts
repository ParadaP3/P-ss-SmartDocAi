import type {
  Customer,
  CustomerMapping,
  Item,
  ItemMapping,
  PoDocument,
  SalesOrder,
  ValidationCategory,
  ValidationLevel,
  ValidationResult,
} from '@/types';
import { VAT_GROUPS, WAREHOUSES } from '@/constants/sap';
import { customerMappingFor, itemMappingFor } from './mapping';
import { calcTotals, round2 } from './so-calc';

export interface ValidationContext {
  customers: Customer[];
  items: Item[];
  customerMappings: CustomerMapping[];
  itemMappings: ItemMapping[];
  /** เอกสารอื่นทั้งหมด (สำหรับตรวจ PO ซ้ำ) */
  documents: PoDocument[];
  salesOrders: SalesOrder[];
}

export const VALIDATION_CATEGORIES: { key: ValidationCategory; label: string; labelTh: string }[] = [
  { key: 'CUSTOMER_MAPPING', label: 'Customer Mapping', labelTh: 'จับคู่ลูกค้ากับ SAP Business Partner' },
  { key: 'ITEM_MAPPING', label: 'Item Mapping', labelTh: 'จับคู่สินค้ากับ SAP ItemCode' },
  { key: 'QUANTITY', label: 'Quantity Validation', labelTh: 'ตรวจสอบจำนวน' },
  { key: 'PRICE', label: 'Price Validation', labelTh: 'ตรวจสอบราคา' },
  { key: 'WAREHOUSE', label: 'Warehouse Validation', labelTh: 'ตรวจสอบคลังสินค้า' },
  { key: 'VAT', label: 'VAT Validation', labelTh: 'ตรวจสอบภาษีมูลค่าเพิ่ม' },
  { key: 'DOCUMENT_TOTAL', label: 'Document Total Validation', labelTh: 'เทียบยอดรวมกับเอกสารต้นฉบับ' },
  { key: 'DUPLICATE_PO', label: 'Duplicate PO Validation', labelTh: 'ตรวจสอบเลขที่ PO ซ้ำ' },
];

/** ส่วนต่างยอดรวมที่ยอมรับได้ (จากการปัดเศษ) */
export const TOTAL_TOLERANCE = 1;
/** ราคาต่างจาก Item Master เกินกี่ % ถึงเตือน */
const PRICE_DEVIATION = 0.2;

const DEAD_STATUSES = ['REJECTED', 'DUPLICATE'];

/** ตรวจสอบ Sales Order ทั้ง 8 หัวข้อ — ทุกหัวข้อจะมีอย่างน้อย 1 ผลลัพธ์ (PASS ถ้าไม่พบปัญหา) */
export const validateSalesOrder = (so: SalesOrder, ctx: ValidationContext): ValidationResult[] => {
  const out: ValidationResult[] = [];
  const add = (category: ValidationCategory, level: ValidationLevel, message: string, lineNum?: number, field?: string) =>
    out.push({ category, level, message, lineNum, field });
  const h = so.header;
  const ln = (n: number) => `บรรทัด ${n}`;

  // 1. Customer Mapping
  if (!h.CardCode) {
    add('CUSTOMER_MAPPING', 'ERROR', 'ยังไม่ได้ระบุ CardCode (Mapping ลูกค้าไม่สำเร็จ)', undefined, 'CardCode');
  } else {
    const cust = ctx.customers.find((c) => c.cardCode === h.CardCode);
    if (!cust) add('CUSTOMER_MAPPING', 'ERROR', `ไม่พบ CardCode ${h.CardCode} ใน SAP Business Partner`, undefined, 'CardCode');
    else {
      // Mapping ผูกกับชื่อลูกค้าตามเอกสาร ไม่ใช่ CardName ที่ผู้ใช้อาจแก้แล้ว
      const nameInDoc = ctx.documents.find((d) => d.id === so.documentId)?.customerName ?? h.CardName;
      const mapping = customerMappingFor(ctx.customerMappings, nameInDoc);
      if (!mapping) add('CUSTOMER_MAPPING', 'WARNING', `ยังไม่มี Customer Mapping สำหรับ "${nameInDoc}"`, undefined, 'CardCode');
      else if (mapping.status !== 'ACTIVE') add('CUSTOMER_MAPPING', 'WARNING', `Customer Mapping ของ "${nameInDoc}" สถานะ ${mapping.status}`, undefined, 'CardCode');
      else if (mapping.sapCardCode !== h.CardCode)
        add('CUSTOMER_MAPPING', 'WARNING', `CardCode ${h.CardCode} ไม่ตรงกับ Customer Mapping (${mapping.sapCardCode})`, undefined, 'CardCode');
      if (h.CardName !== cust.cardName) add('CUSTOMER_MAPPING', 'WARNING', `CardName ไม่ตรงกับ SAP (${cust.cardName})`, undefined, 'CardName');
    }
  }
  if (!h.NumAtCard) add('CUSTOMER_MAPPING', 'ERROR', 'ไม่พบเลขที่ PO ของลูกค้า (NumAtCard)', undefined, 'NumAtCard');
  if (h.DocDueDate && h.DocDate && h.DocDueDate < h.DocDate)
    add('CUSTOMER_MAPPING', 'ERROR', 'DocDueDate ต้องไม่น้อยกว่า DocDate', undefined, 'DocDueDate');

  // 2. Item Mapping
  if (!so.lines.length) add('ITEM_MAPPING', 'ERROR', 'ไม่มีรายการสินค้า');
  const customerId = ctx.customers.find((c) => c.cardCode === h.CardCode)?.id ?? ctx.documents.find((d) => d.id === so.documentId)?.customerId;
  so.lines.forEach((l) => {
    if (!l.ItemCode) add('ITEM_MAPPING', 'ERROR', `${ln(l.LineNum)}: ยังไม่ได้ระบุ ItemCode (Mapping ไม่สำเร็จ)`, l.LineNum, 'ItemCode');
    else if (!ctx.items.some((i) => i.itemCode === l.ItemCode))
      add('ITEM_MAPPING', 'ERROR', `${ln(l.LineNum)}: ไม่พบ ItemCode ${l.ItemCode} ใน SAP`, l.LineNum, 'ItemCode');
    else if (l.CustomerItemCode) {
      const m = itemMappingFor(ctx.itemMappings, customerId, l.CustomerItemCode);
      if (!m) add('ITEM_MAPPING', 'WARNING', `${ln(l.LineNum)}: ยังไม่มี Item Mapping สำหรับ ${l.CustomerItemCode}`, l.LineNum, 'ItemCode');
      else if (m.status !== 'ACTIVE') add('ITEM_MAPPING', 'WARNING', `${ln(l.LineNum)}: Item Mapping ของ ${l.CustomerItemCode} สถานะ ${m.status}`, l.LineNum, 'ItemCode');
      else if (m.sapItemCode !== l.ItemCode)
        add('ITEM_MAPPING', 'WARNING', `${ln(l.LineNum)}: ItemCode ${l.ItemCode} ไม่ตรงกับ Item Mapping (${m.sapItemCode})`, l.LineNum, 'ItemCode');
    }
  });

  // 3. Quantity
  so.lines.forEach((l) => {
    if (!(l.Quantity > 0)) add('QUANTITY', 'ERROR', `${ln(l.LineNum)}: Quantity ต้องมากกว่า 0`, l.LineNum, 'Quantity');
    else if (l.lowConfidenceFields?.includes('Quantity'))
      add('QUANTITY', 'WARNING', `${ln(l.LineNum)}: AI อ่าน Quantity ไม่มั่นใจ (${l.Quantity}) กรุณาเทียบกับเอกสารต้นฉบับ`, l.LineNum, 'Quantity');
  });

  // 4. Price
  so.lines.forEach((l) => {
    if (!(l.UnitPrice > 0)) {
      add('PRICE', 'ERROR', `${ln(l.LineNum)}: UnitPrice ต้องมากกว่า 0`, l.LineNum, 'UnitPrice');
      return;
    }
    if (l.DiscountPercent < 0 || l.DiscountPercent > 100) add('PRICE', 'ERROR', `${ln(l.LineNum)}: DiscountPercent ต้องอยู่ระหว่าง 0–100`, l.LineNum, 'DiscountPercent');
    const item = ctx.items.find((i) => i.itemCode === l.ItemCode);
    if (item && Math.abs(l.UnitPrice - item.unitPrice) / item.unitPrice > PRICE_DEVIATION)
      add('PRICE', 'WARNING', `${ln(l.LineNum)}: UnitPrice ${l.UnitPrice} ต่างจากราคามาตรฐาน ${item.unitPrice} เกิน ${PRICE_DEVIATION * 100}%`, l.LineNum, 'UnitPrice');
    if (l.lowConfidenceFields?.includes('UnitPrice'))
      add('PRICE', 'WARNING', `${ln(l.LineNum)}: AI อ่าน UnitPrice ไม่มั่นใจ`, l.LineNum, 'UnitPrice');
  });

  // 5. Warehouse
  so.lines.forEach((l) => {
    if (!l.WarehouseCode) add('WAREHOUSE', 'ERROR', `${ln(l.LineNum)}: ยังไม่ได้ระบุ WarehouseCode`, l.LineNum, 'WarehouseCode');
    else if (!WAREHOUSES.some((w) => w.code === l.WarehouseCode))
      add('WAREHOUSE', 'ERROR', `${ln(l.LineNum)}: ไม่พบคลัง ${l.WarehouseCode} ใน SAP`, l.LineNum, 'WarehouseCode');
  });

  // 6. VAT
  so.lines.forEach((l) => {
    if (!l.VatGroup) add('VAT', 'ERROR', `${ln(l.LineNum)}: ยังไม่ได้ระบุ VatGroup`, l.LineNum, 'VatGroup');
    else if (!VAT_GROUPS.some((v) => v.code === l.VatGroup)) add('VAT', 'ERROR', `${ln(l.LineNum)}: VatGroup ${l.VatGroup} ไม่ถูกต้อง`, l.LineNum, 'VatGroup');
  });
  if (new Set(so.lines.map((l) => l.VatGroup)).size > 1) add('VAT', 'WARNING', 'เอกสารมีหลาย VatGroup กรุณาตรวจสอบ');

  // 7. Document Total
  const totals = calcTotals(so.lines, so.priceMode);
  const diff = round2(totals.grandTotal - so.originalDocumentTotal);
  if (Math.abs(diff) > TOTAL_TOLERANCE)
    add('DOCUMENT_TOTAL', 'ERROR', `ยอดรวม ${totals.grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ไม่ตรงกับเอกสารต้นฉบับ ${so.originalDocumentTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} (ต่าง ${diff.toLocaleString('th-TH', { minimumFractionDigits: 2 })})`);
  else if (diff !== 0) add('DOCUMENT_TOTAL', 'WARNING', `ยอดรวมต่างจากเอกสารต้นฉบับ ${diff.toFixed(2)} (ภายในเกณฑ์ปัดเศษ ${TOTAL_TOLERANCE} บาท)`);

  // 8. Duplicate PO
  if (h.NumAtCard) {
    const dup = ctx.salesOrders.find((s) => {
      if (s.documentId === so.documentId || s.header.NumAtCard !== h.NumAtCard || s.header.CardCode !== h.CardCode) return false;
      const d = ctx.documents.find((x) => x.id === s.documentId);
      return !d || !DEAD_STATUSES.includes(d.status);
    });
    if (dup) add('DUPLICATE_PO', 'ERROR', `เลขที่ PO ${h.NumAtCard} ซ้ำกับเอกสาร ${dup.documentId}`, undefined, 'NumAtCard');
  }

  // หัวข้อที่ไม่มีปัญหา → PASS
  VALIDATION_CATEGORIES.forEach((c) => {
    if (!out.some((r) => r.category === c.key)) out.push({ category: c.key, level: 'PASS', message: 'ผ่านการตรวจสอบ' });
  });
  return out;
};

export const hasValidationError = (results: ValidationResult[]) => results.some((r) => r.level === 'ERROR');

/** สรุประดับผลรวมต่อหัวข้อ */
export const categoryLevel = (results: ValidationResult[], cat: ValidationCategory): ValidationLevel => {
  const rs = results.filter((r) => r.category === cat);
  if (rs.some((r) => r.level === 'ERROR')) return 'ERROR';
  if (rs.some((r) => r.level === 'WARNING')) return 'WARNING';
  return 'PASS';
};

/** หา issue ระดับสูงสุดของ field หนึ่ง (ใช้ทำ highlight) */
export const fieldIssue = (results: ValidationResult[], field: string, lineNum?: number): ValidationResult | undefined => {
  const rs = results.filter((r) => r.field === field && r.lineNum === lineNum && r.level !== 'PASS');
  return rs.find((r) => r.level === 'ERROR') ?? rs[0];
};
