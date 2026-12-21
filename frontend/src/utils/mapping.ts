import type { CustomerMapping, ItemMapping } from '@/types';

/** เทียบข้อความจากเอกสารโดยไม่สนตัวพิมพ์และช่องว่างซ้ำ */
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Mapping ของชื่อลูกค้าตามเอกสาร (ชื่อไม่ซ้ำกัน) ไม่กรองสถานะ */
export const customerMappingFor = (mappings: CustomerMapping[], nameFromDocument: string) =>
  mappings.find((m) => norm(m.customerNameFromDocument) === norm(nameFromDocument));

/** Mapping ของรหัสสินค้าลูกค้า (ไม่ซ้ำกันภายในลูกค้ารายเดียว) ไม่กรองสถานะ */
export const itemMappingFor = (mappings: ItemMapping[], customerId: string | undefined, customerItemCode: string) =>
  mappings.find((m) => m.customerId === customerId && norm(m.customerItemCode) === norm(customerItemCode));
