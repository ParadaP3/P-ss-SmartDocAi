import { Avatar, Badge, Breadcrumb, Button, Dropdown, Flex, Grid, Popover, Space, Tag, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { Bell, ChevronDown, Home, KeyRound, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, RotateCcw, User as UserIcon } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChangePasswordModal } from '@/components/ChangePasswordModal';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { findPageByPath, PATHS } from '@/constants/routes';
import { ROLE_COLOR, ROLE_LABEL } from '@/constants/roles';
import { useAuth } from '@/contexts/AuthContext';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';
import { useNotifications } from '@/hooks/useNotifications';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from '@/services/config';
import { formatRelative } from '@/utils/format';
import type { NotificationType } from '@/types';

const NOTI_COLOR: Record<NotificationType, string> = {
  INFO: '#2563EB',
  SUCCESS: '#16A34A',
  WARNING: '#EA8A0C',
  ERROR: '#DC2626',
};

interface Props {
  collapsed: boolean;
  onToggle: () => void;
}

export const Header = ({ collapsed, onToggle }: Props) => {
  const { user, logout } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const screens = Grid.useBreakpoint();
  const page = findPageByPath(pathname);
  const { data: notifications = [], markAllRead } = useNotifications();
  const unread = notifications.filter((n) => !n.read).length;
  const isMobile = !screens.lg;
  const { approvalEnabled } = useApprovalConfig();

  const crumbs = [
    { title: <Link to={PATHS.dashboard} aria-label="หน้าแรก"><Home size={14} style={{ verticalAlign: -2 }} /></Link> },
    ...(page ? [{ title: page.group }, { title: page.title }] : []),
  ];

  const notificationPanel = (
    <div style={{ width: 340, maxWidth: '80vw' }}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
        <Typography.Text strong>การแจ้งเตือน</Typography.Text>
        <Button type="link" size="small" disabled={!unread} onClick={() => markAllRead.mutate()}>
          อ่านทั้งหมด
        </Button>
      </Flex>
      <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
        {notifications.length === 0 && <EmptyState compact title="ไม่มีการแจ้งเตือน" />}
        {notifications.map((n) => (
          <div key={n.id} style={{ opacity: n.read ? 0.65 : 1 }}>
            <ListRow
              onClick={n.link ? () => navigate(n.link!) : undefined}
              leading={<span style={{ flex: '0 0 8px', height: 8, borderRadius: '50%', background: NOTI_COLOR[n.type] }} />}
              title={<Typography.Text strong={!n.read}>{n.title}</Typography.Text>}
              description={
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {n.description}
                  <br />
                  {formatRelative(n.createdAt)}
                </Typography.Text>
              }
            />
          </div>
        ))}
      </div>
    </div>
  );

  const handleLogout = async () => {
    await logout();
    navigate(PATHS.login, { replace: true });
  };

  return (
    <Flex align="center" justify="space-between" style={{ height: '100%', gap: 12 }}>
      <Flex align="center" gap={12} style={{ minWidth: 0 }}>
        <Button
          type="text"
          aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          icon={isMobile ? <MenuIcon size={20} /> : collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          onClick={onToggle}
        />
        {!isMobile ? <Breadcrumb items={crumbs} /> : <Typography.Text strong ellipsis>{page?.title ?? 'PASS'}</Typography.Text>}
      </Flex>

      <Space size={isMobile ? 4 : 12} align="center">
        {!approvalEnabled && (
          <Tooltip title="เอกสารใหม่จะถูกส่งสร้าง SO โดยไม่ผ่านผู้อนุมัติ">
            <Tag color="orange" style={{ margin: 0, fontWeight: 600 }}>Approval: ปิด</Tag>
          </Tooltip>
        )}
        <Popover content={notificationPanel} trigger="click" placement="bottomRight" arrow={false}>
          <Button type="text" aria-label="การแจ้งเตือน" icon={<Badge count={unread} size="small" offset={[2, -2]}><Bell size={20} /></Badge>} />
        </Popover>

        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              {
                key: 'profile',
                disabled: true,
                label: (
                  <div style={{ padding: '4px 0' }}>
                    <Typography.Text strong style={{ display: 'block' }}>{user?.fullName}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{user?.email}</Typography.Text>
                  </div>
                ),
              },
              { type: 'divider' },
              USE_MOCK
                ? { key: 'reset', icon: <RotateCcw size={16} />, label: 'รีเซ็ตข้อมูลจำลอง', onClick: () => mockStore.reset() }
                : { key: 'password', icon: <KeyRound size={16} />, label: 'เปลี่ยนรหัสผ่าน', onClick: () => setChangingPassword(true) },
              { key: 'logout', icon: <LogOut size={16} />, label: 'ออกจากระบบ', danger: true, onClick: handleLogout },
            ],
          }}
        >
          <Button type="text" style={{ height: 44, paddingInline: 8 }}>
            <Flex align="center" gap={8}>
              <Avatar size={32} style={{ background: '#1E3A5F' }} icon={<UserIcon size={16} />} />
              {!isMobile && (
                <Flex vertical align="flex-start" style={{ lineHeight: 1.2 }}>
                  <Typography.Text strong style={{ fontSize: 13 }}>{user?.fullName}</Typography.Text>
                  {user && <Tag color={ROLE_COLOR[user.role]} style={{ margin: 0, fontSize: 11, lineHeight: '16px' }}>{ROLE_LABEL[user.role]}</Tag>}
                </Flex>
              )}
              <ChevronDown size={14} />
            </Flex>
          </Button>
        </Dropdown>
      </Space>
      {changingPassword && <ChangePasswordModal open onClose={() => setChangingPassword(false)} />}
    </Flex>
  );
};
