export type MappingStatus = 'ACTIVE' | 'INACTIVE' | 'PENDING';

export interface CustomerMapping {
  id: string;
  customerNameFromDocument: string;
  customerTaxId: string;
  sapCardCode: string;
  sapCardName: string;
  status: MappingStatus;
  updatedBy: string;
  updatedAt: string;
}

export interface ItemMapping {
  id: string;
  customerId: string;
  customerName: string;
  customerItemCode: string;
  customerItemDescription: string;
  sapItemCode: string;
  sapItemName: string;
  uom: string;
  conversionFactor: number;
  status: MappingStatus;
  updatedBy: string;
  updatedAt: string;
}

export interface MappingHistory {
  id: string;
  mappingId: string;
  mappingType: 'CUSTOMER' | 'ITEM';
  action: string;
  oldValue?: string;
  newValue?: string;
  changedBy: string;
  changedAt: string;
}
