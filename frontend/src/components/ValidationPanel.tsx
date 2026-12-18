import { Alert, Flex, Tag, Typography } from 'antd';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ValidationLevel, ValidationResult } from '@/types';
import { categoryLevel, VALIDATION_CATEGORIES } from '@/utils/so-validation';
import { formatDateTime } from '@/utils/format';

const LEVEL: Record<ValidationLevel, { color: string; tag: string; icon: ReactNode }> = {
  PASS: { color: '#15803D', tag: 'success', icon: <CheckCircle2 size={16} color="#15803D" /> },
  WARNING: { color: '#C2410C', tag: 'warning', icon: <AlertTriangle size={16} color="#C2410C" /> },
  ERROR: { color: '#B91C1C', tag: 'error', icon: <XCircle size={16} color="#B91C1C" /> },
};

interface Props {
  results: ValidationResult[];
  validatedAt?: string;
  validatedBy?: string;
  /** มีการแก้ไขหลังจากตรวจสอบล่าสุด */
  stale?: boolean;
}

/** Validation 8 หัวข้อ แสดงผล PASS / WARNING / ERROR */
export const ValidationPanel = ({ results, validatedAt, validatedBy, stale }: Props) => {
  const count = (lv: ValidationLevel) => VALIDATION_CATEGORIES.filter((c) => categoryLevel(results, c.key) === lv).length;

  return (
    <div>
      <Flex gap={8} wrap align="center" style={{ marginBottom: 10 }}>
        <Tag color="success">PASS {count('PASS')}</Tag>
        <Tag color="warning">WARNING {count('WARNING')}</Tag>
        <Tag color="error">ERROR {count('ERROR')}</Tag>
        {validatedAt && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            ตรวจล่าสุด {formatDateTime(validatedAt)}
            {validatedBy ? ` โดย ${validatedBy}` : ''}
          </Typography.Text>
        )}
      </Flex>
      {stale && (
        <Alert type="info" showIcon style={{ marginBottom: 10 }} title="มีการแก้ไขข้อมูลหลังการตรวจสอบล่าสุด — กด Validate เพื่อตรวจสอบอีกครั้ง" />
      )}

      <div role="list">
        {VALIDATION_CATEGORIES.map((c) => {
          const lv = categoryLevel(results, c.key);
          const issues = results.filter((r) => r.category === c.key && r.level !== 'PASS');
          return (
            <div key={c.key} role="listitem" style={{ padding: '8px 0', borderBottom: '1px solid #F1F3F6' }}>
              <Flex justify="space-between" align="center" gap={8}>
                <Flex align="center" gap={8}>
                  {LEVEL[lv].icon}
                  <div>
                    <Typography.Text strong style={{ fontSize: 13 }}>{c.label}</Typography.Text>
                    <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{c.labelTh}</Typography.Text>
                  </div>
                </Flex>
                <Tag color={LEVEL[lv].tag} style={{ margin: 0 }}>{lv}</Tag>
              </Flex>
              {issues.length > 0 && (
                <ul style={{ margin: '6px 0 0 24px', padding: 0 }}>
                  {issues.map((r, i) => (
                    <li key={i} style={{ fontSize: 12, color: LEVEL[r.level].color, marginBottom: 2 }}>
                      {r.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
