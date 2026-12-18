import type { ReactNode } from 'react';
import { Button, DatePicker, Flex, Input, Select } from 'antd';
import { RotateCcw, Search } from 'lucide-react';
import dayjs from 'dayjs';

export interface FilterOption {
  label: ReactNode;
  value: string;
}

export interface SelectFilterConfig {
  key: string;
  placeholder: string;
  options: FilterOption[];
  multiple?: boolean;
  width?: number;
  loading?: boolean;
}

export interface SearchFilterValues {
  search?: string;
  from?: string;
  to?: string;
  /** ค่าของ select filter ตาม key (single = string, multiple = string[]) */
  [key: string]: string | string[] | undefined;
}

interface Props {
  values: SearchFilterValues;
  onChange: (values: SearchFilterValues) => void;
  searchPlaceholder?: string;
  /** แสดง Date Range Filter */
  dateRange?: boolean;
  selects?: SelectFilterConfig[];
  extra?: ReactNode;
}

/** Reusable Search & Filter Bar — ค่าทั้งหมดเป็นแบบ controlled เพื่อ sync กับ URL ได้ */
export const SearchFilter = ({ values, onChange, searchPlaceholder = 'ค้นหา...', dateRange, selects = [], extra }: Props) => {
  const set = (key: string, v: string | string[] | undefined) =>
    onChange({ ...values, [key]: Array.isArray(v) && v.length === 0 ? undefined : v || undefined });

  const hasValue = Object.values(values).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));

  return (
    <Flex gap={8} wrap align="center">
      <Input
        allowClear
        prefix={<Search size={16} color="#9CA3AF" />}
        placeholder={searchPlaceholder}
        value={(values.search as string) ?? ''}
        onChange={(e) => set('search', e.target.value)}
        style={{ width: 260 }}
        aria-label="ค้นหา"
      />
      {dateRange && (
        <DatePicker.RangePicker
          format="DD/MM/YYYY"
          value={values.from && values.to ? [dayjs(values.from as string), dayjs(values.to as string)] : null}
          onChange={(r) =>
            onChange({
              ...values,
              from: r?.[0]?.format('YYYY-MM-DD') ?? undefined,
              to: r?.[1]?.format('YYYY-MM-DD') ?? undefined,
            })
          }
          aria-label="ช่วงวันที่"
        />
      )}
      {selects.map((s) => (
        <Select
          key={s.key}
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          mode={s.multiple ? 'multiple' : undefined}
          maxTagCount="responsive"
          placeholder={s.placeholder}
          options={s.options}
          loading={s.loading}
          value={values[s.key] as string | string[] | undefined}
          onChange={(v) => set(s.key, v as string | string[] | undefined)}
          style={{ width: s.width ?? 200 }}
          aria-label={s.placeholder}
        />
      ))}
      {hasValue && (
        <Button icon={<RotateCcw size={14} />} onClick={() => onChange({})}>
          ล้างตัวกรอง
        </Button>
      )}
      {extra}
    </Flex>
  );
};
