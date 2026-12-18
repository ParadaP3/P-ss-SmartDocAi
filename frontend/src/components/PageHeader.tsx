import type { ReactNode } from 'react';
import { Flex, Typography } from 'antd';

interface Props {
  title: ReactNode;
  subtitle?: ReactNode;
  extra?: ReactNode;
}

export const PageHeader = ({ title, subtitle, extra }: Props) => (
  <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 20 }}>
    <div>
      <Typography.Title level={3} style={{ margin: 0, fontWeight: 600 }}>
        {title}
      </Typography.Title>
      {subtitle && (
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>
          {subtitle}
        </Typography.Text>
      )}
    </div>
    {extra && (
      <Flex gap={8} wrap align="center">
        {extra}
      </Flex>
    )}
  </Flex>
);
