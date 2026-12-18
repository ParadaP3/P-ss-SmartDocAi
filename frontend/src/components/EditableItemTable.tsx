import type { ReactNode } from 'react';
import { Button, ConfigProvider, Input, InputNumber, Popconfirm, Select, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Plus, Trash2 } from 'lucide-react';
import type { Item, PriceMode, SOLine, ValidationResult } from '@/types';
import { UOMS, VAT_GROUPS, WAREHOUSES } from '@/constants/sap';
import { calcLineTotal, grossFromUnit, unitFromGross } from '@/utils/so-calc';
import { formatNumber } from '@/utils/format';
import { FieldTip, getFieldState } from './field-status';

interface Props {
  lines: SOLine[];
  priceMode: PriceMode;
  items: Item[];
  results: ValidationResult[];
  readOnly?: boolean;
  defaultWarehouse?: string;
  defaultVatGroup?: string;
  onChange: (lines: SOLine[]) => void;
}

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** SO Lines — ตารางแก้ไขรายการสินค้า (เพิ่ม/ลบ/แก้ไข) */
export const EditableItemTable = ({ lines, priceMode, items, results, readOnly, defaultWarehouse = 'WH01', defaultVatGroup = 'S07', onChange }: Props) => {
  /** แก้ไข 1 บรรทัด: ลบ field ออกจาก lowConfidence (ผู้ใช้ตรวจแล้ว) และคำนวณ LineTotal ใหม่ */
  const update = (lineNum: number, patch: Partial<SOLine>, fields: (keyof SOLine)[]) =>
    onChange(
      lines.map((l) => {
        if (l.LineNum !== lineNum) return l;
        const next = { ...l, ...patch, lowConfidenceFields: l.lowConfidenceFields?.filter((f) => !fields.includes(f)) };
        return { ...next, LineTotal: calcLineTotal(next, priceMode) };
      }),
    );

  const addLine = () => {
    const LineNum = lines.reduce((m, l) => Math.max(m, l.LineNum), 0) + 1;
    onChange([
      ...lines,
      {
        LineNum,
        CustomerItemCode: '',
        ItemCode: '',
        ItemDescription: '',
        Quantity: 1,
        UoM: 'PCS',
        WarehouseCode: defaultWarehouse,
        UnitPrice: 0,
        GrossPrice: 0,
        DiscountPercent: 0,
        VatGroup: defaultVatGroup,
        LineTotal: 0,
      },
    ]);
  };

  const cell = (line: SOLine, field: keyof SOLine, render: (status?: 'error' | 'warning') => ReactNode) => {
    const state = getFieldState(results, field, line.LineNum, !!line.lowConfidenceFields?.includes(field));
    return <FieldTip state={state}>{render(state.status)}</FieldTip>;
  };

  const activePrice = priceMode === 'EXCLUDE_VAT' ? 'UnitPrice' : 'GrossPrice';
  const priceTitle = (field: 'UnitPrice' | 'GrossPrice', hint: string) => (
    <Tooltip title={`${hint}${activePrice === field ? ' — ใช้คำนวณตาม Price Mode ปัจจุบัน' : ''}`}>
      <span style={{ color: activePrice === field ? '#1E3A5F' : undefined, fontWeight: activePrice === field ? 700 : undefined }}>{field}</span>
    </Tooltip>
  );

  const columns: ColumnsType<SOLine> = [
    { title: 'Line No.', dataIndex: 'LineNum', width: 64, fixed: 'left', align: 'center' },
    {
      title: 'Customer Item Code',
      width: 140,
      render: (_, l) => cell(l, 'CustomerItemCode', (s) => <Input size="small" status={s} value={l.CustomerItemCode} onChange={(e) => update(l.LineNum, { CustomerItemCode: e.target.value }, ['CustomerItemCode'])} />),
    },
    {
      title: 'ItemCode',
      width: 150,
      render: (_, l) =>
        cell(l, 'ItemCode', (s) => (
          <Select
            size="small"
            showSearch
            status={s}
            style={{ width: '100%' }}
            placeholder="เลือกสินค้า"
            value={l.ItemCode || undefined}
            optionFilterProp="label"
            popupMatchSelectWidth={340}
            options={items.map((i) => ({ value: i.itemCode, label: `${i.itemCode} — ${i.itemName}` }))}
            onChange={(code: string) => {
              const it = items.find((i) => i.itemCode === code);
              if (!it) return;
              const unit = l.UnitPrice > 0 ? l.UnitPrice : it.unitPrice;
              update(
                l.LineNum,
                { ItemCode: code, ItemDescription: it.itemName, UoM: it.uom, WarehouseCode: it.defaultWarehouse, UnitPrice: unit, GrossPrice: grossFromUnit(unit, l.VatGroup) },
                ['ItemCode', 'ItemDescription'],
              );
            }}
          />
        )),
    },
    {
      title: 'ItemDescription',
      width: 220,
      render: (_, l) => cell(l, 'ItemDescription', (s) => <Input size="small" status={s} value={l.ItemDescription} onChange={(e) => update(l.LineNum, { ItemDescription: e.target.value }, ['ItemDescription'])} />),
    },
    {
      title: 'Quantity',
      width: 110,
      align: 'right',
      render: (_, l) =>
        cell(l, 'Quantity', (s) => (
          <InputNumber size="small" status={s} min={0} style={{ width: '100%' }} value={l.Quantity} onChange={(v) => update(l.LineNum, { Quantity: Number(v ?? 0) }, ['Quantity'])} />
        )),
    },
    {
      title: 'UoM',
      width: 90,
      render: (_, l) =>
        cell(l, 'UoM', (s) => (
          <Select size="small" status={s} style={{ width: '100%' }} value={l.UoM} options={UOMS.map((u) => ({ value: u, label: u }))} onChange={(v: string) => update(l.LineNum, { UoM: v }, ['UoM'])} />
        )),
    },
    {
      title: 'WarehouseCode',
      width: 120,
      render: (_, l) =>
        cell(l, 'WarehouseCode', (s) => (
          <Select
            size="small"
            status={s}
            style={{ width: '100%' }}
            value={l.WarehouseCode || undefined}
            popupMatchSelectWidth={240}
            options={WAREHOUSES.map((w) => ({ value: w.code, label: `${w.code} — ${w.name}` }))}
            labelRender={(o) => o.value}
            onChange={(v: string) => update(l.LineNum, { WarehouseCode: v }, ['WarehouseCode'])}
          />
        )),
    },
    {
      title: priceTitle('UnitPrice', 'ราคาต่อหน่วยก่อน VAT'),
      width: 120,
      align: 'right',
      render: (_, l) =>
        cell(l, 'UnitPrice', (s) => (
          <InputNumber
            size="small"
            status={s}
            min={0}
            step={0.01}
            style={{ width: '100%' }}
            value={l.UnitPrice}
            onChange={(v) => {
              const unit = Number(v ?? 0);
              update(l.LineNum, { UnitPrice: unit, GrossPrice: grossFromUnit(unit, l.VatGroup) }, ['UnitPrice', 'GrossPrice']);
            }}
          />
        )),
    },
    {
      title: priceTitle('GrossPrice', 'ราคาต่อหน่วยรวม VAT'),
      width: 120,
      align: 'right',
      render: (_, l) =>
        cell(l, 'GrossPrice', (s) => (
          <InputNumber
            size="small"
            status={s}
            min={0}
            step={0.01}
            style={{ width: '100%' }}
            value={l.GrossPrice}
            onChange={(v) => {
              const gross = Number(v ?? 0);
              update(l.LineNum, { GrossPrice: gross, UnitPrice: unitFromGross(gross, l.VatGroup) }, ['UnitPrice', 'GrossPrice']);
            }}
          />
        )),
    },
    {
      title: 'DiscountPercent',
      width: 110,
      align: 'right',
      render: (_, l) =>
        cell(l, 'DiscountPercent', (s) => (
          <InputNumber size="small" status={s} min={0} max={100} style={{ width: '100%' }} value={l.DiscountPercent} onChange={(v) => update(l.LineNum, { DiscountPercent: Number(v ?? 0) }, ['DiscountPercent'])} />
        )),
    },
    {
      title: 'VatGroup',
      width: 96,
      render: (_, l) =>
        cell(l, 'VatGroup', (s) => (
          <Select
            size="small"
            status={s}
            style={{ width: '100%' }}
            value={l.VatGroup || undefined}
            popupMatchSelectWidth={220}
            options={VAT_GROUPS.map((v) => ({ value: v.code, label: `${v.code} — ${v.name}` }))}
            labelRender={(o) => o.value}
            onChange={(v: string) =>
              // คงราคาฝั่งที่ใช้คำนวณตาม Price Mode แล้วแปลงอีกฝั่ง
              update(
                l.LineNum,
                priceMode === 'EXCLUDE_VAT'
                  ? { VatGroup: v, GrossPrice: grossFromUnit(l.UnitPrice, v) }
                  : { VatGroup: v, UnitPrice: unitFromGross(l.GrossPrice, v) },
                ['VatGroup'],
              )
            }
          />
        )),
    },
    {
      title: (
        <Tooltip title={priceMode === 'EXCLUDE_VAT' ? 'ยอดก่อน VAT หลังหักส่วนลด' : 'ยอดรวม VAT หลังหักส่วนลด'}>
          LineTotal
        </Tooltip>
      ),
      width: 130,
      align: 'right',
      fixed: 'right',
      render: (_, l) => <Typography.Text strong>{money(l.LineTotal)}</Typography.Text>,
    },
    {
      title: 'Action',
      width: 64,
      align: 'center',
      fixed: 'right',
      render: (_, l) => (
        <Popconfirm title={`ลบรายการบรรทัด ${l.LineNum}?`} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }} onConfirm={() => onChange(lines.filter((x) => x.LineNum !== l.LineNum))} disabled={readOnly}>
          <Button type="text" danger size="small" icon={<Trash2 size={15} />} disabled={readOnly} aria-label={`ลบบรรทัด ${l.LineNum}`} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <ConfigProvider componentDisabled={readOnly}>
      <Table<SOLine>
        size="small"
        rowKey="LineNum"
        bordered
        dataSource={lines}
        columns={columns}
        pagination={false}
        scroll={{ x: 1540 }}
        locale={{ emptyText: 'ยังไม่มีรายการสินค้า' }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={11} align="right">
              <Typography.Text type="secondary">รวม {formatNumber(lines.length)} รายการ</Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={11} align="right">
              <Typography.Text strong>{money(lines.reduce((s, l) => s + l.LineTotal, 0))}</Typography.Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={12} />
          </Table.Summary.Row>
        )}
      />
      {!readOnly && (
        <Button type="dashed" block icon={<Plus size={16} />} onClick={addLine} style={{ marginTop: 10 }}>
          เพิ่มรายการสินค้า
        </Button>
      )}
    </ConfigProvider>
  );
};
