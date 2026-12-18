import { Button, Card, Result, Tag } from 'antd';
import { Construction } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/PageHeader';
import { findPageByPath, PATHS } from '@/constants/routes';

/** หน้าที่ยังไม่พัฒนาใน Phase นี้ */
export const PlaceholderPage = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const page = findPageByPath(pathname);
  return (
    <>
      <PageHeader title={page?.title ?? 'หน้าจอ'} subtitle={page?.titleTh} extra={page && <Tag>{page.screen}</Tag>} />
      <Card>
        <Result
          icon={<Construction size={56} color="#EA8A0C" style={{ margin: '0 auto' }} />}
          title="อยู่ระหว่างพัฒนา"
          subTitle={`หน้าจอ ${page?.title ?? ''} จะพร้อมใช้งานใน Phase ถัดไป`}
          extra={<Button type="primary" onClick={() => navigate(PATHS.dashboard)}>กลับไปหน้า Dashboard</Button>}
        />
      </Card>
    </>
  );
};

export default PlaceholderPage;
