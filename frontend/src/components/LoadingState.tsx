import { Flex, Spin, Typography } from 'antd';

interface Props {
  tip?: string;
  height?: number | string;
}

export const LoadingState = ({ tip = 'กำลังโหลดข้อมูล...', height = 240 }: Props) => (
  <Flex vertical align="center" justify="center" gap={12} style={{ minHeight: height, width: '100%' }} role="status">
    <Spin size="large" />
    <Typography.Text type="secondary">{tip}</Typography.Text>
  </Flex>
);
