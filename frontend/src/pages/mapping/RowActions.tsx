import { Button, Popconfirm, Space, Tooltip } from 'antd';
import { History, Pencil, Power, PowerOff } from 'lucide-react';
import type { MappingStatus } from '@/types';

interface Props {
  id: string;
  status: MappingStatus;
  busy: boolean;
  onEdit: () => void;
  onHistory: () => void;
  onToggle: (active: boolean) => void;
}

/** ปุ่มต่อแถวของตาราง Mapping: แก้ไข, เปิด/ปิดใช้งาน, ประวัติ */
export const RowActions = ({ id, status, busy, onEdit, onHistory, onToggle }: Props) => {
  const active = status === 'ACTIVE';
  const toggleLabel = active ? 'Deactivate' : 'Activate';
  return (
    <Space size={4}>
      <Tooltip title="Edit Mapping">
        <Button size="small" type={status === 'PENDING' ? 'primary' : 'default'} icon={<Pencil size={14} />} aria-label={`Edit ${id}`} onClick={onEdit} />
      </Tooltip>
      <Popconfirm
        title={`${toggleLabel} ${id}?`}
        description={active ? 'เอกสารที่ใช้ Mapping นี้จะมี Validation WARNING ใน SO Review' : 'เอกสารที่ยังไม่ได้จับคู่จะใช้ Mapping นี้ทันที'}
        okText={toggleLabel}
        cancelText="ยกเลิก"
        placement="topRight"
        disabled={status === 'PENDING'}
        onConfirm={() => onToggle(!active)}
      >
        <Tooltip title={status === 'PENDING' ? 'ต้องแก้ไขเพื่อเลือกรหัส SAP ก่อน' : toggleLabel} placement="bottom">
          <Button size="small" danger={active} disabled={status === 'PENDING'} loading={busy} icon={active ? <PowerOff size={14} /> : <Power size={14} />} aria-label={`${toggleLabel} ${id}`} />
        </Tooltip>
      </Popconfirm>
      <Tooltip title="Mapping History">
        <Button size="small" icon={<History size={14} />} aria-label={`History ${id}`} onClick={onHistory} />
      </Tooltip>
    </Space>
  );
};
