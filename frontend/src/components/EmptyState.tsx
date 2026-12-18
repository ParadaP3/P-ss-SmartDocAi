import type { ReactNode } from 'react';
import { Empty, Typography } from 'antd';

interface Props {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}

export const EmptyState = ({ title = 'ไม่พบข้อมูล', description, action, compact }: Props) => (
  <Empty
    image={compact ? Empty.PRESENTED_IMAGE_SIMPLE : Empty.PRESENTED_IMAGE_DEFAULT}
    style={{ padding: compact ? '16px 0' : '40px 0' }}
    description={
      <>
        <Typography.Text strong style={{ display: 'block' }}>
          {title}
        </Typography.Text>
        {description && <Typography.Text type="secondary">{description}</Typography.Text>}
      </>
    }
  >
    {action}
  </Empty>
);
