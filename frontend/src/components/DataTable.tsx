import type { ReactNode } from 'react';
import { Card, Flex, Table, type TableProps } from 'antd';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';

interface Props<T> extends Omit<TableProps<T>, 'title'> {
  /** แถบด้านบน เช่น SearchFilter */
  toolbar?: ReactNode;
  /** ปุ่มด้านขวาของ toolbar เช่น Refresh / Export */
  actions?: ReactNode;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  defaultPageSize?: number;
}

/** Reusable Data Table — ห่อ antd Table พร้อม toolbar, pagination, empty/error state */
export const DataTable = <T extends object>({
  toolbar,
  actions,
  error,
  onRetry,
  emptyTitle = 'ไม่พบข้อมูล',
  emptyDescription,
  defaultPageSize = 10,
  pagination,
  locale,
  ...rest
}: Props<T>) => (
  <Card styles={{ body: { padding: 0 } }}>
    {(toolbar || actions) && (
      <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ padding: 16, borderBottom: '1px solid #F0F0F0' }}>
        {/* basis 260px: จอแคบให้ปุ่มตกไปบรรทัดถัดไป แทนการบีบตัวกรอง */}
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>{toolbar}</div>
        {actions && (
          <Flex gap={8} wrap>
            {actions}
          </Flex>
        )}
      </Flex>
    )}
    {error ? (
      <div style={{ padding: 16 }}>
        <ErrorState error={error} onRetry={onRetry} />
      </div>
    ) : (
      <Table<T>
        scroll={{ x: 'max-content' }}
        pagination={
          pagination === false
            ? false
            : {
                defaultPageSize,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50, 100],
                showTotal: (total, [a, b]) => `${a}-${b} จาก ${total} รายการ`,
                ...pagination,
              }
        }
        locale={{ emptyText: <EmptyState title={emptyTitle} description={emptyDescription} />, ...locale }}
        {...rest}
      />
    )}
  </Card>
);
