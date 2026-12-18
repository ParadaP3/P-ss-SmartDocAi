import type { PriceMode, SOLine } from '@/types';
import { VAT_GROUPS } from '@/constants/sap';

/** อัตรา VAT มาตรฐาน (ใช้กับ VatGroup ที่ไม่รู้จัก) */
export const VAT_RATE = 0.07;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

export const vatRateOf = (vatGroup: string) => VAT_GROUPS.find((v) => v.code === vatGroup)?.rate ?? VAT_RATE;

type PriceLine = Pick<SOLine, 'Quantity' | 'UnitPrice' | 'GrossPrice' | 'DiscountPercent' | 'VatGroup'>;

/**
 * ราคาที่ใช้คำนวณตาม Price Mode
 * - EXCLUDE_VAT: UnitPrice (ราคาก่อน VAT)
 * - INCLUDE_VAT: GrossPrice (ราคารวม VAT แล้ว)
 */
export const priceFor = (line: PriceLine, mode: PriceMode) => (mode === 'INCLUDE_VAT' ? line.GrossPrice : line.UnitPrice);

/** LineTotal ตามฐานของ Price Mode (ก่อน VAT หรือรวม VAT) หลังหักส่วนลด */
export const calcLineTotal = (line: PriceLine, mode: PriceMode = 'EXCLUDE_VAT') =>
  round2((line.Quantity || 0) * (priceFor(line, mode) || 0) * (1 - (line.DiscountPercent || 0) / 100));

/** แปลงราคาระหว่างก่อน VAT ↔ รวม VAT ตาม VatGroup ของบรรทัด (เก็บทศนิยม 4 ตำแหน่งเหมือน SAP) */
export const grossFromUnit = (unit: number, vatGroup: string) => round4(unit * (1 + vatRateOf(vatGroup)));
export const unitFromGross = (gross: number, vatGroup: string) => round4(gross / (1 + vatRateOf(vatGroup)));

export interface SOTotals {
  /** มูลค่าก่อนส่วนลด (ฐานก่อน VAT) */
  subtotal: number;
  discountAmount: number;
  /** มูลค่าหลังส่วนลด ก่อน VAT */
  netAmount: number;
  vatAmount: number;
  grandTotal: number;
}

/**
 * คำนวณยอดรวมเอกสาร โดยไม่คำนวณภาษีซ้ำ
 * - EXCLUDE_VAT: VAT = Net × อัตรา แล้วบวกเพิ่ม
 * - INCLUDE_VAT: LineTotal รวม VAT อยู่แล้ว → ถอด VAT ออก (Net = Gross / (1 + อัตรา)) ไม่บวก VAT เพิ่ม
 * VAT คำนวณรวมตาม VatGroup ระดับเอกสารแล้วปัดเศษครั้งเดียวต่อกลุ่ม
 */
export const calcTotals = (lines: PriceLine[], mode: PriceMode): SOTotals => {
  const byGroup = new Map<string, { gross: number; net: number }>();
  let subtotal = 0;
  lines.forEach((l) => {
    const rate = vatRateOf(l.VatGroup);
    const lineTotal = calcLineTotal(l, mode);
    const beforeDiscount = round2((l.Quantity || 0) * (priceFor(l, mode) || 0));
    subtotal += mode === 'INCLUDE_VAT' ? beforeDiscount / (1 + rate) : beforeDiscount;
    const g = byGroup.get(l.VatGroup) ?? { gross: 0, net: 0 };
    if (mode === 'INCLUDE_VAT') g.gross += lineTotal;
    else g.net += lineTotal;
    byGroup.set(l.VatGroup, g);
  });

  let netAmount = 0;
  let vatAmount = 0;
  byGroup.forEach((g, group) => {
    const rate = vatRateOf(group);
    if (mode === 'INCLUDE_VAT') {
      const gross = round2(g.gross);
      const net = round2(gross / (1 + rate));
      netAmount += net;
      vatAmount += gross - net;
    } else {
      const net = round2(g.net);
      netAmount += net;
      vatAmount += round2(net * rate);
    }
  });

  netAmount = round2(netAmount);
  vatAmount = round2(vatAmount);
  subtotal = round2(subtotal);
  return {
    subtotal,
    discountAmount: round2(subtotal - netAmount),
    netAmount,
    vatAmount,
    grandTotal: round2(netAmount + vatAmount),
  };
};

/** คำนวณ LineTotal ใหม่ทุกบรรทัดตาม Price Mode */
export const recalcLines = <T extends PriceLine & { LineTotal: number }>(lines: T[], mode: PriceMode): T[] =>
  lines.map((l) => ({ ...l, LineTotal: calcLineTotal(l, mode) }));
