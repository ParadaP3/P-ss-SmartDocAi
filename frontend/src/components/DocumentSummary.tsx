import { Alert, Flex, Segmented, Typography } from 'antd';
import type { PriceMode } from '@/types';
import type { SOTotals } from '@/utils/so-calc';
import { round2 } from '@/utils/so-calc';
import { TOTAL_TOLERANCE } from '@/utils/so-validation';

interface Props {
  totals: SOTotals;
  originalTotal: number;
  currency: string;
  priceMode: PriceMode;
  readOnly?: boolean;
  onPriceModeChange: (mode: PriceMode) => void;
}

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Document Summary — สรุปยอดและเทียบกับยอดในเอกสารต้นฉบับ */
export const DocumentSummary = ({ totals, originalTotal, currency, priceMode, readOnly, onPriceModeChange }: Props) => {
  const diff = round2(totals.grandTotal - originalTotal);
  const diffColor = diff === 0 ? '#15803D' : Math.abs(diff) <= TOTAL_TOLERANCE ? '#C2410C' : '#B91C1C';

  const row = (label: string, value: string, opts: { strong?: boolean; color?: string; hint?: string } = {}) => (
    <Flex justify="space-between" align="baseline" style={{ padding: '6px 0', borderBottom: '1px solid #F1F3F6' }}>
      <Typography.Text type={opts.strong ? undefined : 'secondary'} strong={opts.strong}>
        {label}
        {opts.hint && <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 6 }}>{opts.hint}</Typography.Text>}
      </Typography.Text>
      <Typography.Text strong={opts.strong} style={{ color: opts.color, fontSize: opts.strong ? 16 : 14, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography.Text>
    </Flex>
  );

  return (
    <div>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 8 }}>
        <Typography.Text strong>Price Mode</Typography.Text>
        <Segmented<PriceMode>
          value={priceMode}
          disabled={readOnly}
          onChange={onPriceModeChange}
          options={[
            { value: 'EXCLUDE_VAT', label: 'ราคาก่อน VAT' },
            { value: 'INCLUDE_VAT', label: 'ราคารวม VAT' },
          ]}
        />
      </Flex>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
        {priceMode === 'EXCLUDE_VAT'
          ? 'คำนวณจาก UnitPrice (ก่อน VAT) แล้วบวก VAT ตาม VatGroup'
          : 'คำนวณจาก GrossPrice (รวม VAT แล้ว) และถอด VAT ออกจากยอดรวม — ไม่บวก VAT ซ้ำ'}
      </Typography.Paragraph>

      {row('Subtotal', money(totals.subtotal), { hint: 'ก่อนส่วนลด' })}
      {row('Discount', totals.discountAmount ? `-${money(totals.discountAmount)}` : money(0))}
      {row('Net Amount', money(totals.netAmount), { hint: 'ก่อน VAT' })}
      {row('VAT Amount', money(totals.vatAmount))}
      {row('Grand Total', `${money(totals.grandTotal)} ${currency}`, { strong: true })}
      {row('Original Document Total', `${money(originalTotal)} ${currency}`, { hint: 'ยอดในเอกสาร PO' })}
      {row('Difference Amount', `${diff > 0 ? '+' : ''}${money(diff)}`, { strong: true, color: diffColor })}

      {Math.abs(diff) > TOTAL_TOLERANCE && (
        <Alert
          type="error"
          showIcon
          style={{ marginTop: 10 }}
          title="ยอดรวมไม่ตรงกับเอกสารต้นฉบับ"
          description="ตรวจสอบ Quantity, UnitPrice และ DiscountPercent ของแต่ละบรรทัดเทียบกับเอกสารด้านซ้าย"
        />
      )}
    </div>
  );
};
