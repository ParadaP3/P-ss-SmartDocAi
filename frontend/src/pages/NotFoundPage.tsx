import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';
import { PATHS } from '@/constants/routes';

export const NotFoundPage = () => {
  const navigate = useNavigate();
  return (
    <Result
      status="404"
      title="ไม่พบหน้าที่ต้องการ"
      extra={<Button type="primary" onClick={() => navigate(PATHS.dashboard)}>กลับไปหน้า Dashboard</Button>}
    />
  );
};
