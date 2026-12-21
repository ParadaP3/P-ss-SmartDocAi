import { Flex, Tag, Timeline, Typography } from 'antd';
import type { AuditAction, AuditLog, AuditResult } from '@/types';
import { formatDateTime } from '@/utils/format';
import { EmptyState } from './EmptyState';

const ACTION_LABEL: Record<AuditAction, string> = {
  LOGIN: 'เข้าสู่ระบบ',
  LOGOUT: 'ออกจากระบบ',
  UPLOAD: 'อัปโหลดเอกสาร',
  AI_EXTRACT: 'AI อ่านเอกสาร',
  MAPPING: 'จับคู่ Master Data',
  EDIT: 'แก้ไขข้อมูล',
  VALIDATE: 'ตรวจสอบข้อมูล',
  SUBMIT: 'ส่งขออนุมัติ',
  APPROVE: 'อนุมัติ',
  REJECT: 'ปฏิเสธ',
  RETURN: 'ส่งกลับแก้ไข',
  AUTO_APPROVED: 'อนุมัติอัตโนมัติ (Approval ปิด)',
  POST_SAP: 'ส่งข้อมูลเข้า SAP',
  VERIFY_SAP: 'ตรวจสอบผลใน SAP',
  RETRY: 'สั่งประมวลผลใหม่',
  SETTINGS: 'เปลี่ยนการตั้งค่า',
};

const RESULT: Record<AuditResult, { color: string; tag: string }> = {
  SUCCESS: { color: '#16A34A', tag: 'success' },
  WARNING: { color: '#EA8A0C', tag: 'warning' },
  FAILED: { color: '#DC2626', tag: 'error' },
};

interface Props {
  logs: AuditLog[];
  emptyText?: string;
}

/** Timeline ประวัติการทำงาน (เรียงตามลำดับที่ส่งเข้ามา) */
export const AuditTimeline = ({ logs, emptyText = 'ยังไม่มีประวัติ' }: Props) =>
  logs.length === 0 ? (
    <EmptyState compact title={emptyText} />
  ) : (
    <Timeline
      style={{ paddingTop: 8 }}
      items={logs.map((l) => ({
        key: l.id,
        color: RESULT[l.result].color,
        content: (
          <div>
            <Flex gap={8} align="center" wrap>
              <Typography.Text strong>{ACTION_LABEL[l.action]}</Typography.Text>
              {l.result !== 'SUCCESS' && <Tag color={RESULT[l.result].tag} style={{ margin: 0 }}>{l.result}</Tag>}
            </Flex>
            <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
              {formatDateTime(l.timestamp)} · {l.username}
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
