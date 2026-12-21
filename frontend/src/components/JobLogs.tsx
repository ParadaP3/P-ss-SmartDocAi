import { Timeline, Typography } from 'antd';
import type { ProcessingLog } from '@/types';
import { formatDateTime } from '@/utils/format';

const COLOR: Record<ProcessingLog['level'], string> = { INFO: '#2563EB', WARN: '#EA8A0C', ERROR: '#DC2626' };

/** Processing Log ของงานหนึ่งงาน */
export const JobLogs = ({ logs }: { logs: ProcessingLog[] }) => (
  <Timeline
    style={{ paddingTop: 12 }}
    items={logs.map((l, i) => ({
      key: i,
      color: COLOR[l.level],
      content: (
        <>
          <Typography.Text type={l.level === 'ERROR' ? 'danger' : undefined}>{l.message}</Typography.Text>
          <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{formatDateTime(l.at)} · {l.level}</Typography.Text>
        </>
      ),
    }))}
  />
);
