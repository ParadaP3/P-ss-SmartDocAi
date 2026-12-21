import { Flex, Tag, Timeline, Typography } from 'antd';
import type { AuditLog } from '@/types';
import { AUDIT_ACTION_LABEL, AUDIT_RESULT } from '@/constants/audit';
import { formatDateTime } from '@/utils/format';
import { EmptyState } from './EmptyState';

interface Props {
  logs: AuditLog[];
  emptyText?: string;
  /** แสดง Document ID (ใช้เมื่อรวมหลายเอกสาร) */
  showDocument?: boolean;
}

/** Timeline ประวัติการทำงาน (เรียงตามลำดับที่ส่งเข้ามา) */
export const AuditTimeline = ({ logs, emptyText = 'ยังไม่มีประวัติ', showDocument }: Props) =>
  logs.length === 0 ? (
    <EmptyState compact title={emptyText} />
  ) : (
    <Timeline
      style={{ paddingTop: 8 }}
      items={logs.map((l) => ({
        key: l.id,
        color: AUDIT_RESULT[l.result].color,
        content: (
          <div>
            <Flex gap={8} align="center" wrap>
              <Typography.Text strong>{AUDIT_ACTION_LABEL[l.action]}</Typography.Text>
              {l.result !== 'SUCCESS' && <Tag color={AUDIT_RESULT[l.result].tag} style={{ margin: 0 }}>{l.result}</Tag>}
            </Flex>
            <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
              {formatDateTime(l.timestamp)} · {l.username}{showDocument && l.documentId ? ` · ${l.documentId}` : ''}
            </Typography.Text>
            {(l.fieldName || l.oldValue || l.newValue) && (
              <div style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
                {l.fieldName && <Typography.Text>{l.fieldName}: </Typography.Text>}
                {(l.fieldName || l.oldValue) && (
                  <>
                    <Typography.Text delete={!!l.oldValue} type="secondary">{l.oldValue || '(ว่าง)'}</Typography.Text>
                    {' → '}
                  </>
                )}
                <Typography.Text>{l.newValue || '(ว่าง)'}</Typography.Text>
              </div>
            )}
            {l.remark && <Typography.Text type="secondary" style={{ fontSize: 13 }}>{l.remark}</Typography.Text>}
          </div>
        ),
      }))}
    />
  );
