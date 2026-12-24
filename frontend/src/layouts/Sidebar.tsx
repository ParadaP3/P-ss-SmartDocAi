import { useMemo } from 'react';
import { Menu, type MenuProps } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { MENU_GROUPS, PAGES, findPageByPath } from '@/constants/routes';
import { MENU_ICONS } from '@/constants/menu-icons';
import { useAuth } from '@/contexts/AuthContext';
import logo from '@/assets/logo.png';

interface Props {
  collapsed: boolean;
  onNavigate?: () => void;
}

export const Sidebar = ({ collapsed, onNavigate }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const selected = findPageByPath(pathname)?.key;

  const items = useMemo<MenuProps['items']>(
    () =>
      MENU_GROUPS.map((group) => {
        const children = PAGES.filter((p) => p.group === group && user && p.roles.includes(user.role)).map((p) => ({
          key: p.key,
          icon: MENU_ICONS[p.key],
          label: p.title,
          title: `${p.title} — ${p.titleTh}`,
        }));
        return children.length ? { type: 'group' as const, key: group, label: collapsed ? '' : group, children } : null;
      }).filter(Boolean),
    [user, collapsed],
  );

  return (
    <>
      <div className={`sider-brand${collapsed ? ' sider-brand--collapsed' : ''}`}>
        {collapsed ? (
          // ยุบ sidebar: ครอปเหลือเฉพาะไอคอนเอกสารจากรูปเดียวกัน
          <div className="sider-brand__mark" role="img" aria-label="P@ss-SmartDocAI" style={{ backgroundImage: `url(${logo})` }} />
        ) : (
          <img className="sider-brand__img" src={logo} alt="P@ss-SmartDocAI ระบบจัดการเอกสารอัจฉริยะ" />
        )}
      </div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={selected ? [selected] : []}
        items={items}
        style={{ borderInlineEnd: 0, paddingTop: 8 }}
        onClick={({ key }) => {
          const page = PAGES.find((p) => p.key === key);
          if (page) navigate(page.path);
          onNavigate?.();
        }}
      />
    </>
  );
};
