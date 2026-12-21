import { Flex, Tag, Typography } from 'antd';
import type { SalesOrder } from '@/types';

/** ชื่อผู้อนุมัติ หรือ Tag "อนุมัติอัตโนมัติ" สำหรับ SO ที่สร้างระหว่างปิด Approval */
export const ApprovedBy = ({ so }: { so: SalesOrder }) =>
  so.approvalType === 'AUTO' ? (
    <Flex vertical align="flex-start" gap={2}>
      <Tag color="orange" style={{ margin: 0 }}>อนุมัติอัตโนมัติ</Tag>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{so.approvedBy} · โดย {so.confirmedBy}</Typography.Text>
    </Flex>
  ) : (
    <>{so.approvedBy ?? '-'}</>
  );
