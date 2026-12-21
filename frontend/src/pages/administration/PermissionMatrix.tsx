import { Alert, Card, Table, Tag } from 'antd';
import { Check, Minus } from 'lucide-react';
import type { Role } from '@/types';
import { ACTION_PERMISSIONS } from '@/constants/permissions';
import { ALL_ROLES, ROLE_COLOR, ROLE_LABEL } from '@/constants/roles';
import { MENU_GROUPS, PAGES } from '@/constants/routes';
import { useApprovalConfig } from '@/hooks/useApprovalConfig';

interface Row {
  key: string;
  label: string;
  roles?: Role[];
  children?: Row[];
}

/** สิทธิ์ต่อ Role — อ่านจากค่ากลางเดียวกับที่ใช้ซ่อนเมนูและป้องกันหน้า */
export const PermissionMatrix = () => {
  const { approverRoles } = useApprovalConfig();
  const rows: Row[] = [
    ...MENU_GROUPS.map((group) => ({
      key: group,
      label: `เมนู ${group}`,
      children: PAGES.filter((p) => p.group === group).map((p) => ({ key: p.key, label: `${p.title} (${p.titleTh})`, roles: p.roles })),
    })),
    {
      key: 'ACTIONS',
      label: 'ปุ่มและการทำงาน',
      children: [
        ...ACTION_PERMISSIONS.map((a) => ({ ...a, key: `action-${a.key}` })),
        { key: 'action-approve', label: 'Approve, Reject, Return for Correction', roles: approverRoles as Role[] },
      ],
    },
  ];

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="สิทธิ์นี้เป็นการจำลองฝั่งหน้าเว็บเท่านั้น"
        description="ใช้ซ่อนเมนูและปุ่มตาม Role ไม่ใช่ระบบรักษาความปลอดภัย ระบบจริงต้องตรวจสิทธิ์ที่ Backend ทุกครั้ง"
      />
      <Card styles={{ body: { padding: 0 } }}>
        <Table<Row>
          size="middle"
          pagination={false}
          dataSource={rows}
          expandable={{ defaultExpandAllRows: true }}
          scroll={{ x: 640 }}
          columns={[
            { title: 'สิทธิ์', dataIndex: 'label', render: (v: string, r) => (r.children ? <strong>{v}</strong> : v) },
            ...ALL_ROLES.map((role) => ({
              title: <Tag color={ROLE_COLOR[role]} style={{ margin: 0 }}>{ROLE_LABEL[role]}</Tag>,
              key: role,
              width: 90,
              align: 'center' as const,
              render: (_: unknown, r: Row) =>
                r.roles &&
                (r.roles.includes(role) ? (
                  <Check size={18} color="#15803D" role="img" aria-label="มีสิทธิ์" />
                ) : (
                  <Minus size={18} color="#94A3B8" role="img" aria-label="ไม่มีสิทธิ์" />
                )),
            })),
          ]}
        />
      </Card>
    </>
  );
};
