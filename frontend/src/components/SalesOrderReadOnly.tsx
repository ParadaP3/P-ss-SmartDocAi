import { useMemo } from 'react';
import { Card, Flex } from 'antd';
import type { SalesOrder, ValidationResult } from '@/types';
import { calcTotals } from '@/utils/so-calc';
import type { ValidationContext } from '@/utils/so-validation';
import { DocumentSummary } from './DocumentSummary';
import { EditableItemTable } from './EditableItemTable';
import { SalesOrderForm } from './SalesOrderForm';

interface Props {
  salesOrder: SalesOrder;
  context: ValidationContext;
  /** ใช้ highlight field ที่มีปัญหา */
  results?: ValidationResult[];
}

const noop = () => undefined;

/** ข้อมูล SO แบบอ่านอย่างเดียว (Header, Lines, Summary) ใช้ใน Approval Center และ SO History */
export const SalesOrderReadOnly = ({ salesOrder: so, context, results = [] }: Props) => {
  const totals = useMemo(() => calcTotals(so.lines, so.priceMode), [so]);
  return (
    <Flex vertical gap={12}>
      <Card title="SO Header" size="small">
        <SalesOrderForm header={so.header} customers={context.customers} results={results} readOnly onChange={noop} />
      </Card>
      <Card title="SO Lines" size="small">
        <EditableItemTable lines={so.lines} priceMode={so.priceMode} items={context.items} results={results} readOnly onChange={noop} />
      </Card>
      <Card title="Document Summary" size="small">
        <DocumentSummary totals={totals} originalTotal={so.originalDocumentTotal} currency={so.header.DocCurrency} priceMode={so.priceMode} readOnly onPriceModeChange={noop} />
      </Card>
    </Flex>
  );
};
