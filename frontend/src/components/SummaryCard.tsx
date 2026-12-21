import type { ReactNode } from 'react';
import { Card, Flex, Skeleton, Typography } from 'antd';
import { ChevronRight } from 'lucide-react';
import { formatNumber } from '@/utils/format';

interface Props {
  title: string;
  subtitle?: string;
  value: number;
  icon: ReactNode;
  color: string;
  bg: string;
  loading?: boolean;
  /** แสดงแบบสีเทา (ฟีเจอร์ที่ปิดใช้งาน) */
  muted?: boolean;
  onClick?: () => void;
}

export const SummaryCard = ({ title, subtitle, value, icon, color, bg, loading, muted, onClick }: Props) => (
  <Card
    className={`summary-card${onClick ? ' summary-card--clickable' : ''}`}
    onClick={onClick}
    style={muted ? { background: '#F8FAFC' } : undefined}
    styles={{ body: { padding: 18 } }}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={(e) => {
      if (onClick && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onClick();
      }
    }}
  >
    <Flex justify="space-between" align="flex-start">
      <div
        style={{ width: 42, height: 42, borderRadius: 10, background: bg, color, display: 'grid', placeItems: 'center' }}
        aria-hidden
      >
        {icon}
      </div>
      {onClick && <ChevronRight size={16} color="#9CA3AF" />}
    </Flex>
    <div style={{ marginTop: 14 }}>
      {loading ? (
        <Skeleton.Input active size="small" style={{ width: 60 }} />
      ) : (
        <Typography.Text style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1, color: muted ? '#94A3B8' : '#111827' }}>{formatNumber(value)}</Typography.Text>
      )}
      <Typography.Text style={{ display: 'block', fontWeight: 600, marginTop: 4 }}>{title}</Typography.Text>
      {subtitle && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {subtitle}
        </Typography.Text>
      )}
    </div>
  </Card>
);
