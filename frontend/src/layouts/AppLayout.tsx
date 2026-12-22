import { useEffect, useState } from 'react';
import { Drawer, Grid, Layout } from 'antd';
import { Outlet, useLocation } from 'react-router-dom';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { MockBanner } from '@/components/MockBanner';
import { useAuth } from '@/contexts/AuthContext';
import { USE_MOCK } from '@/services/config';
import { findPageByPath } from '@/constants/routes';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

const COLLAPSE_KEY = 'pass-sider-collapsed';

export const AppLayout = () => {
  const screens = Grid.useBreakpoint();
  const isMobile = screens.lg === false;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    const page = findPageByPath(pathname);
    document.title = page ? `${page.title} | PASS` : 'PASS AI Sales Order Integration';
  }, [pathname]);

  const toggle = () => (isMobile ? setDrawerOpen((o) => !o) : setCollapsed((c) => !c));

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {isMobile ? (
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          placement="left"
          size={260}
          closable={false}
          styles={{ body: { padding: 0, background: '#14283F' } }}
        >
          <Sidebar collapsed={false} onNavigate={() => setDrawerOpen(false)} />
        </Drawer>
      ) : (
        <Layout.Sider
          collapsible
          trigger={null}
          collapsed={collapsed}
          width={248}
          collapsedWidth={72}
          style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}
        >
          <Sidebar collapsed={collapsed} />
        </Layout.Sider>
      )}
      <Layout>
        <Layout.Header style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #E4E8EE' }}>
          <Header collapsed={collapsed} onToggle={toggle} />
        </Layout.Header>
        {USE_MOCK ? (
          <MockBanner />
        ) : (
          <MockBanner text="เชื่อมต่อ Backend (อยู่ระหว่างพัฒนา) — หน้าที่ยังไม่มี API จะแสดงข้อผิดพลาด" />
        )}
        <ChangePasswordModal open={!!user?.mustChangePassword} forced />
        <Layout.Content>
          <main className="app-content">
            <Outlet />
          </main>
        </Layout.Content>
      </Layout>
    </Layout>
  );
};
