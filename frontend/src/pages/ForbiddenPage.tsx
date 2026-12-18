import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';
import { PATHS } from '@/constants/routes';

export const ForbiddenPage = () => {
  const navigate = useNavigate();
  return (
    <Result
      status="403"
      title="ไม่มีสิทธิ์เข้าถึง"
      subTitle="Role ของคุณไม่สามารถเข้าถึงหน้านี้ได้ (การจำกัดสิทธิ์นี้เป็นการจำลอง)"
      extra={<Button type="primary" onClick={() => navigate(PATHS.dashboard)}>กลับไปหน้า Dashboard</Button>}
    />
  );
};
