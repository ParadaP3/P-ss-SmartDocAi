import { Button, Result } from 'antd';
import { RotateCw } from 'lucide-react';

interface Props {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
}

export const ErrorState = ({ title = 'เกิดข้อผิดพลาดในการโหลดข้อมูล', error, onRetry }: Props) => (
  <Result
    status="error"
    title={title}
    subTitle={error instanceof Error ? error.message : 'กรุณาลองใหม่อีกครั้ง'}
    extra={
      onRetry && (
        <Button type="primary" icon={<RotateCw size={16} />} onClick={onRetry}>
          ลองใหม่
        </Button>
      )
    }
  />
);
