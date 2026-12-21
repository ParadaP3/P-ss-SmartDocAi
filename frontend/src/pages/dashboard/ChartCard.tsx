import { useState, type ReactNode } from 'react';
import { Card, Segmented, Table, Tooltip } from 'antd';
import { BarChart3, Table2 } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export interface ChartTable {
  columns: { key: string; title: string; align?: 'left' | 'right' }[];
  rows: object[];
}

interface Props {
  title: string;
  subtitle?: string;
  height?: number;
  empty?: boolean;
  table: ChartTable;
  children: ReactNode;
}

/** การ์ดกราฟพร้อมมุมมองตาราง (เพื่อการเข้าถึง) */
export const ChartCard = ({ title, subtitle, height = 260, empty, table, children }: Props) => {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <Card
      title={
        <div style={{ padding: '4px 0' }}>
          <div>{title}</div>
          {subtitle && <div title={subtitle} style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12, fontWeight: 400, color: '#6B7280' }}>{subtitle}</div>}
        </div>
      }
      extra={
        <Segmented
          size="small"
          value={view}
          onChange={(v) => setView(v as 'chart' | 'table')}
          options={[
            { value: 'chart', icon: <Tooltip title="กราฟ"><BarChart3 size={14} style={{ verticalAlign: -2 }} /></Tooltip> },
            { value: 'table', icon: <Tooltip title="ตาราง"><Table2 size={14} style={{ verticalAlign: -2 }} /></Tooltip> },
          ]}
        />
      }
      styles={{ body: { padding: '12px 16px 16px' } }}
      style={{ height: '100%' }}
    >
      {empty ? (
        <div style={{ height }}>
          <EmptyState compact title="ไม่มีข้อมูลในช่วงเวลาที่เลือก" />
        </div>
      ) : view === 'chart' ? (
        <div style={{ height }}>{children}</div>
      ) : (
        <Table
          size="small"
          pagination={false}
          scroll={{ y: height - 40 }}
          rowKey={(_, i) => String(i)}
          dataSource={table.rows as Record<string, ReactNode>[]}
          columns={table.columns.map((c) => ({ key: c.key, dataIndex: c.key, title: c.title, align: c.align }))}
        />
      )}
    </Card>
  );
};
