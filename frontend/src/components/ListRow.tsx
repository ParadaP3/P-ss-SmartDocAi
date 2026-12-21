import type { ReactNode } from 'react';
import { Flex } from 'antd';

interface Props {
  title: ReactNode;
  description?: ReactNode;
  /** ส่วนหน้าแถว เช่น จุดสีสถานะ */
  leading?: ReactNode;
  /** ส่วนท้ายแถว เช่น Tag หรือไอคอน */
  extra?: ReactNode;
  onClick?: () => void;
}

/** แถวรายการแบบสั้น (แทน antd List ที่เลิกรองรับแล้ว) */
export const ListRow = ({ title, description, leading, extra, onClick }: Props) => (
  <Flex
    className={`list-row${onClick ? ' list-row--clickable' : ''}`}
    align="center"
    gap={12}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onClick={onClick}
    onKeyDown={(e) => {
      if (onClick && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onClick();
      }
    }}
  >
    {leading}
    <div style={{ flex: 1, minWidth: 0 }}>
      <div>{title}</div>
      {description}
    </div>
    {extra}
  </Flex>
);
