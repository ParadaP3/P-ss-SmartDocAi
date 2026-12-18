import type { ReactNode } from 'react';
import { Col, DatePicker, Form, Input, Row, Select } from 'antd';
import dayjs from 'dayjs';
import type { Customer, SOHeader, ValidationResult } from '@/types';
import { CURRENCIES, PAYMENT_TERMS } from '@/constants/sap';
import { FieldTip, getFieldState } from './field-status';

interface Props {
  header: SOHeader;
  customers: Customer[];
  results: ValidationResult[];
  lowConfidence?: (keyof SOHeader)[];
  readOnly?: boolean;
  onChange: (patch: Partial<SOHeader>, field: keyof SOHeader) => void;
}

const LABEL: Record<keyof SOHeader, string> = {
  CardCode: 'รหัสลูกค้าใน SAP',
  CardName: 'ชื่อลูกค้า',
  NumAtCard: 'เลขที่ PO ของลูกค้า',
  DocDate: 'วันที่เอกสาร',
  DocDueDate: 'วันที่ส่งสินค้า',
  TaxDate: 'วันที่ใบกำกับภาษี',
  DocCurrency: 'สกุลเงิน',
  PaymentTerms: 'เงื่อนไขการชำระเงิน',
  Branch: 'สาขา',
  ShipToAddress: 'ที่อยู่จัดส่ง',
  Comments: 'หมายเหตุ',
};

/** SO Header — ชื่อ Field คงตาม SAP Business One */
export const SalesOrderForm = ({ header, customers, results, lowConfidence = [], readOnly, onChange }: Props) => {
  const item = (field: keyof SOHeader, control: (status?: 'error' | 'warning') => ReactNode, span = 12) => {
    const state = getFieldState(results, field, undefined, lowConfidence.includes(field));
    return (
      <Col xs={24} md={span}>
        <Form.Item label={field} tooltip={LABEL[field]} style={{ marginBottom: 12 }} validateStatus={state.status ?? ''}>
          <FieldTip state={state}>{control(state.status)}</FieldTip>
        </Form.Item>
      </Col>
    );
  };

  const date = (field: 'DocDate' | 'DocDueDate' | 'TaxDate') =>
    item(
      field,
      (status) => (
        <DatePicker
          style={{ width: '100%' }}
          format="DD/MM/YYYY"
          status={status}
          disabled={readOnly}
          allowClear={false}
          value={header[field] ? dayjs(header[field]) : null}
          onChange={(d) => d && onChange({ [field]: d.format('YYYY-MM-DD') }, field)}
        />
      ),
      8,
    );

  return (
    <Form layout="vertical" size="middle" disabled={readOnly} requiredMark={false}>
      <Row gutter={12}>
        {item('CardCode', (status) => (
          <Select
            showSearch
            status={status}
            placeholder="ค้นหา CardCode / ชื่อลูกค้า"
            value={header.CardCode || undefined}
            optionFilterProp="label"
            popupMatchSelectWidth={false}
            options={customers.map((c) => ({ value: c.cardCode, label: `${c.cardCode} — ${c.cardName}` }))}
            onChange={(code: string) => {
              const c = customers.find((x) => x.cardCode === code);
              onChange({ CardCode: code, CardName: c?.cardName ?? header.CardName, PaymentTerms: c?.paymentTerms ?? header.PaymentTerms }, 'CardCode');
            }}
          />
        ))}
        {item('CardName', (status) => <Input status={status} value={header.CardName} onChange={(e) => onChange({ CardName: e.target.value }, 'CardName')} />)}
        {item('NumAtCard', (status) => <Input status={status} value={header.NumAtCard} onChange={(e) => onChange({ NumAtCard: e.target.value }, 'NumAtCard')} />)}
        {item('Branch', (status) => <Input status={status} value={header.Branch} onChange={(e) => onChange({ Branch: e.target.value }, 'Branch')} />)}
        {date('DocDate')}
        {date('DocDueDate')}
        {date('TaxDate')}
        {item('DocCurrency', (status) => (
          <Select status={status} value={header.DocCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} onChange={(v: string) => onChange({ DocCurrency: v }, 'DocCurrency')} />
        ))}
        {item('PaymentTerms', (status) => (
          <Select status={status} value={header.PaymentTerms} options={PAYMENT_TERMS.map((c) => ({ value: c, label: c }))} onChange={(v: string) => onChange({ PaymentTerms: v }, 'PaymentTerms')} />
        ))}
        {item('ShipToAddress', (status) => (
          <Input.TextArea status={status} rows={2} value={header.ShipToAddress} onChange={(e) => onChange({ ShipToAddress: e.target.value }, 'ShipToAddress')} />
        ), 24)}
        {item('Comments', (status) => (
          <Input.TextArea status={status} rows={2} maxLength={254} value={header.Comments} onChange={(e) => onChange({ Comments: e.target.value }, 'Comments')} />
        ), 24)}
      </Row>
    </Form>
  );
};
