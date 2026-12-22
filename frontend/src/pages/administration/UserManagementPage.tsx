import { useMemo, useState } from 'react';
import { Alert, App, Button, Form, Input, Modal, Popconfirm, Select, Space, Tabs, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { KeyRound, Pencil, RotateCw, UserCheck, UserPlus, UserX } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Role, User, UserRequest, UserStatus } from '@/types';
import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { SearchFilter, type SearchFilterValues } from '@/components/SearchFilter';
import { ALL_ROLES, ROLE_COLOR, ROLE_LABEL } from '@/constants/roles';
import { useAuth } from '@/contexts/AuthContext';
import { USE_MOCK } from '@/services/config';
import { userService } from '@/services/user.service';
import { formatDateTime } from '@/utils/format';
import { PermissionMatrix } from './PermissionMatrix';

const ROLE_OPTIONS = ALL_ROLES.map((value) => ({ value, label: ROLE_LABEL[value] }));
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

interface EditorProps {
  /** null = เพิ่มรายการใหม่ */
  editRow: User | null;
  saving: boolean;
  editingSelf: boolean;
  onSave: (req: UserRequest) => void;
  onCancel: () => void;
}

/** ฟอร์มเพิ่ม/แก้ไข — mount ใหม่ทุกครั้งที่เปิด เพื่อไม่ให้ค่าจากการเปิดครั้งก่อนค้าง */
const UserEditor = ({ editRow, saving, editingSelf, onSave, onCancel }: EditorProps) => {
  const [form] = Form.useForm<UserRequest>();
  return (
    <Modal
      open
      title={editRow ? `Edit User · ${editRow.username}` : 'Add User'}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      onCancel={onCancel}
      onOk={() => form.submit()}
    >
      <Form<UserRequest>
        form={form}
        layout="vertical"
        initialValues={editRow ?? { role: 'SALES' }}
        onFinish={onSave}
      >
        <Form.Item
          name="username"
          label="Username"
          rules={[
            { required: true, message: 'กรุณาระบุ Username' },
            { pattern: /^[a-zA-Z0-9._-]{3,30}$/, message: 'ใช้ตัวอักษรอังกฤษ ตัวเลข . _ - ยาว 3–30 ตัว' },
          ]}
        >
          <Input disabled={!!editRow} autoComplete="off" />
        </Form.Item>
        <Form.Item name="fullName" label="Full Name" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุชื่อ' }]}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ required: true, message: 'กรุณาระบุอีเมล' }, { type: 'email', message: 'รูปแบบอีเมลไม่ถูกต้อง' }]}>
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item name="department" label="Department" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุแผนก' }]}>
          <Input maxLength={60} />
        </Form.Item>
        <Form.Item name="role" label="Role" rules={[{ required: true }]} extra={editingSelf ? 'เปลี่ยน Role ของตัวเองไม่ได้' : undefined}>
          <Select options={ROLE_OPTIONS} disabled={editingSelf} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

/** SCREEN 12 — User Management */
const UserManagementPage = () => {
  const { message } = App.useApp();
  const { user: me } = useAuth();
  const [filters, setFilters] = useState<SearchFilterValues>({});
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [tempPassword, setTempPassword] = useState<{ username: string; password: string } | null>(null);
  const qc = useQueryClient();
  const { data = [], isLoading, isFetching, error, refetch } = useQuery({ queryKey: ['users'], queryFn: userService.list });
  // Backend: ต้องโหลดรายการใหม่เอง (mock รีเฟรชผ่าน mockStore อยู่แล้ว)
  const refreshUsers = () => void qc.invalidateQueries({ queryKey: ['users'] });

  const save = useMutation({
    mutationFn: (v: { req: UserRequest; id?: string }) => userService.save(v.req, v.id),
    onSuccess: (_, v) => {
      setEditing(null);
      refreshUsers();
      if (v.id) message.success(USE_MOCK ? 'บันทึกแล้ว มีผลเมื่อผู้ใช้เข้าสู่ระบบครั้งถัดไป' : 'บันทึกแล้ว ถ้าเปลี่ยน Role ผู้ใช้ต้องเข้าสู่ระบบใหม่');
      else message.success(USE_MOCK ? 'เพิ่มผู้ใช้แล้ว เข้าสู่ระบบได้ด้วยรหัสผ่านทดลอง' : 'เพิ่มผู้ใช้แล้ว กด Reset Password เพื่อออกรหัสผ่านชั่วคราว');
    },
    onError: (e) => message.error(errorText(e, 'บันทึกไม่สำเร็จ')),
  });
  const toggle = useMutation({
    mutationFn: (v: { user: User; active: boolean }) => userService.setActive(v.user.id, v.active),
    onSuccess: (_, v) => {
      refreshUsers();
      message.success(`${v.active ? 'เปิด' : 'ปิด'}ใช้งาน ${v.user.username} แล้ว`);
    },
    onError: (e) => message.error(errorText(e, 'เปลี่ยนสถานะไม่สำเร็จ')),
  });
  const reset = useMutation({
    mutationFn: (user: User) => userService.resetPassword(user.id),
    onSuccess: (r, user) => setTempPassword({ username: user.username, password: r.temporaryPassword }),
    onError: (e) => message.error(errorText(e, 'รีเซ็ตรหัสผ่านไม่สำเร็จ')),
  });

  const rows = useMemo(() => {
    const s = filters.search?.trim().toLowerCase();
    return data.filter(
      (u) =>
        (!filters.role || u.role === filters.role) &&
        (!filters.status || u.status === filters.status) &&
        (!s || [u.username, u.fullName, u.email, u.department].some((v) => v.toLowerCase().includes(s))),
    );
  }, [data, filters]);

  const columns: ColumnsType<User> = [
    { title: 'Username', dataIndex: 'username', sorter: (a, b) => a.username.localeCompare(b.username), render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
    { title: 'Full Name', dataIndex: 'fullName', sorter: (a, b) => a.fullName.localeCompare(b.fullName) },
    { title: 'Email', dataIndex: 'email' },
    { title: 'Department', dataIndex: 'department' },
    { title: 'Role', dataIndex: 'role', render: (v: Role) => <Tag color={ROLE_COLOR[v]}>{ROLE_LABEL[v]}</Tag> },
    { title: 'Status', dataIndex: 'status', render: (v: UserStatus) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v}</Tag> },
    { title: 'Last Login', dataIndex: 'lastLogin', sorter: (a, b) => (a.lastLogin ?? '').localeCompare(b.lastLogin ?? ''), render: (v?: string) => formatDateTime(v) },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      render: (_, r) => {
        const active = r.status === 'ACTIVE';
        const self = r.id === me?.id;
        const label = active ? 'Deactivate' : 'Activate';
        return (
          <Space size={4}>
            <Tooltip title="Edit User">
              <Button size="small" icon={<Pencil size={14} />} aria-label={`Edit ${r.username}`} onClick={() => setEditing(r)} />
            </Tooltip>
            {!USE_MOCK && (
              <Popconfirm
                title={`Reset Password ${r.username}?`}
                description="ออกรหัสผ่านชั่วคราวใหม่ และยกเลิก session ที่เปิดอยู่ของผู้ใช้นี้"
                okText="Reset"
                cancelText="ยกเลิก"
                placement="topRight"
                disabled={self}
                onConfirm={() => reset.mutate(r)}
              >
                <Tooltip title={self ? 'เปลี่ยนรหัสผ่านของตัวเองที่เมนูผู้ใช้มุมขวาบน' : 'Reset Password'} placement="bottom">
                  <Button
                    size="small"
                    disabled={self}
                    loading={reset.isPending && reset.variables.id === r.id}
                    icon={<KeyRound size={14} />}
                    aria-label={`Reset password ${r.username}`}
                  />
                </Tooltip>
              </Popconfirm>
            )}
            <Popconfirm title={`${label} ${r.username}?`} okText={label} cancelText="ยกเลิก" placement="topRight" disabled={self} onConfirm={() => toggle.mutate({ user: r, active: !active })}>
              <Tooltip title={self ? 'ปิดใช้งานบัญชีของตัวเองไม่ได้' : label} placement="bottom">
                <Button
                  size="small"
                  danger={active}
                  disabled={self}
                  loading={toggle.isPending && toggle.variables.user.id === r.id}
                  icon={active ? <UserX size={14} /> : <UserCheck size={14} />}
                  aria-label={`${label} ${r.username}`}
                />
              </Tooltip>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const editRow = editing === 'new' ? null : editing;

  const userTable = (
    <DataTable<User>
      rowKey="id"
      loading={isLoading}
      dataSource={rows}
      columns={columns}
      error={error}
      onRetry={() => refetch()}
      emptyTitle="ไม่พบผู้ใช้งาน"
      toolbar={
        <SearchFilter
          values={filters}
          onChange={setFilters}
          searchPlaceholder="ค้นหาชื่อ, อีเมล, แผนก"
          selects={[
            { key: 'role', placeholder: 'Role ทั้งหมด', options: ROLE_OPTIONS, width: 160 },
            { key: 'status', placeholder: 'สถานะทั้งหมด', options: ['ACTIVE', 'INACTIVE'].map((value) => ({ value, label: value })), width: 160 },
          ]}
        />
      }
      actions={<Button icon={<RotateCw size={16} />} onClick={() => refetch()} loading={isFetching && !isLoading}>รีเฟรช</Button>}
    />
  );

  return (
    <>
      <PageHeader
        title="User Management"
        subtitle={USE_MOCK ? 'จัดการผู้ใช้งานและ Role (ระบบจำลอง)' : 'จัดการผู้ใช้งานและ Role'}
        extra={<Button type="primary" icon={<UserPlus size={16} />} onClick={() => setEditing('new')}>Add User</Button>}
      />
      <Tabs
        items={[
          { key: 'users', label: 'ผู้ใช้งาน', children: userTable },
          { key: 'matrix', label: 'Permission Matrix', children: <PermissionMatrix /> },
        ]}
      />

      {tempPassword && (
        <Modal
          open
          title={`รหัสผ่านชั่วคราว · ${tempPassword.username}`}
          okText="ปิด"
          cancelButtonProps={{ style: { display: 'none' } }}
          closable={false}
          maskClosable={false}
          onOk={() => setTempPassword(null)}
        >
          <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="แสดงครั้งเดียว ปิดหน้าต่างนี้แล้วดูอีกไม่ได้" description="ส่งให้ผู้ใช้ทางช่องทางที่ปลอดภัย ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก" />
          <Typography.Paragraph copyable={{ text: tempPassword.password }} code style={{ fontSize: 18, textAlign: 'center' }}>
            {tempPassword.password}
          </Typography.Paragraph>
        </Modal>
      )}

      {editing && (
        <UserEditor editRow={editRow} saving={save.isPending} editingSelf={!!editRow && editRow.id === me?.id} onSave={(req) => save.mutate({ req, id: editRow?.id })} onCancel={() => setEditing(null)} />
      )}
    </>
  );
};

export default UserManagementPage;
