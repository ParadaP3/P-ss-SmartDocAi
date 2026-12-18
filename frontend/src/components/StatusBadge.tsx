import { Tooltip } from 'antd';
import type { DocumentStatus } from '@/types';
import { STATUS_CONFIG } from '@/constants/status';

interface Props {
  status: DocumentStatus;
  /** แสดงคำอธิบายภาษาไทยแทนรหัสสถานะ */
  thai?: boolean;
  size?: 'small' | 'default';
}

/** Reusable Status Tag — สีมาจาก STATUS_CONFIG ส่วนกลาง */
export const StatusBadge = ({ status, thai = false, size = 'default' }: Props) => {
  const cfg = STATUS_CONFIG[status];
  return (
    <Tooltip title={thai ? status : cfg.labelTh}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: size === 'small' ? '0 8px' : '2px 10px',
          borderRadius: 999,
          fontSize: size === 'small' ? 11 : 12,
          fontWeight: 600,
          lineHeight: size === 'small' ? '20px' : '20px',
          color: cfg.color,
          background: cfg.bg,
          whiteSpace: 'nowrap',
          letterSpacing: 0.2,
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', opacity: 0.85 }} />
        {thai ? cfg.labelTh : status}
      </span>
    </Tooltip>
  );
};
