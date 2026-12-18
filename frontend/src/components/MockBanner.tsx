import { Alert } from 'antd';

export const MockBanner = ({ text }: { text?: string }) => (
  <Alert
    type="warning"
    showIcon
    banner
    title={text ?? 'ระบบจำลอง (Mock Data) — ไม่ได้เชื่อมต่อ SAP Business One หรือฐานข้อมูลจริง'}
  />
);
