export type ValidationLevel = 'PASS' | 'WARNING' | 'ERROR';

export type ValidationCategory =
  | 'CUSTOMER_MAPPING'
  | 'ITEM_MAPPING'
  | 'QUANTITY'
  | 'PRICE'
  | 'WAREHOUSE'
  | 'VAT'
  | 'DOCUMENT_TOTAL'
  | 'DUPLICATE_PO';

export interface ValidationResult {
  category: ValidationCategory;
  level: ValidationLevel;
  message: string;
  lineNum?: number;
  field?: string;
}
