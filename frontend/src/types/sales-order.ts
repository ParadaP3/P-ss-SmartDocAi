import type { ValidationResult } from './validation';

export type PriceMode = 'EXCLUDE_VAT' | 'INCLUDE_VAT';

export type SalesOrderStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'POSTED' | 'FAILED' | 'CANCELLED';

/** SO Header — คงชื่อ Field ตาม SAP Business One */
export interface SOHeader {
  CardCode: string;
  CardName: string;
  NumAtCard: string;
  DocDate: string;
  DocDueDate: string;
  TaxDate: string;
  DocCurrency: string;
  PaymentTerms: string;
  Branch: string;
  ShipToAddress: string;
  Comments?: string;
}

export interface SOLine {
  LineNum: number;
  CustomerItemCode: string;
  ItemCode: string;
  ItemDescription: string;
  Quantity: number;
  UoM: string;
  WarehouseCode: string;
  UnitPrice: number;
  GrossPrice: number;
  DiscountPercent: number;
  VatGroup: string;
  LineTotal: number;
  /** field ที่ AI ไม่มั่นใจ */
  lowConfidenceFields?: (keyof SOLine)[];
}

export interface SalesOrder {
  id: string;
  documentId: string;
  header: SOHeader;
  lines: SOLine[];
  priceMode: PriceMode;
  originalDocumentTotal: number;
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  grandTotal: number;
  netAmount?: number;
  /** field ใน SO Header ที่ AI ไม่มั่นใจ */
  headerLowConfidence?: (keyof SOHeader)[];
  /** ผล Validation ล่าสุด */
  lastValidation?: { at: string; by: string; results: ValidationResult[] };
  status: SalesOrderStatus;
  sapDocEntry?: number;
  sapDocNum?: number;
  approvedBy?: string;
  postedAt?: string;
  createdAt: string;
  updatedAt: string;
}
