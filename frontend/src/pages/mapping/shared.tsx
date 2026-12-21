import { Modal, Tag, Timeline, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { MappingHistory, MappingStatus } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { formatDateTime } from '@/utils/format';

const STATUS: Record<MappingStatus, { color: string; label: string }> = {
  ACTIVE: { color: 'success', label: 'ใช้งาน' },
  INACTIVE: { color: 'default', label: 'ปิดใช้งาน' },
  PENDING: { color: 'warning', label: 'รอจับคู่' },
};

export const MAPPING_STATUS_OPTIONS = (Object.keys(STATUS) as MappingStatus[]).map((value) => ({ value, label: `${value} · ${STATUS[value].label}` }));

export const MappingStatusTag = ({ status }: { status: MappingStatus }) => <Tag color={STATUS[status].color}>{status}</Tag>;

export const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** ข้อความแจ้งผลหลังบันทึก รวมเอกสารที่จับคู่ครบเพราะการแก้ไขนี้ */
export const savedText = (base: string, completed: string[]) => (completed.length ? `${base} · ${completed.join(', ')} จับคู่ครบแล้ว พร้อมตรวจสอบ` : base);

interface HistoryProps {
  /** null = ปิด */
  mappingId: string | null;
  load: (id: string) => Promise<MappingHistory[]>;
  onClose: () => void;
}

export const MappingHistoryModal = ({ mappingId, load, onClose }: HistoryProps) => {
  const { data = [], isLoading, error, refetch } = useQuery({
    queryKey: ['mapping-history', mappingId],
    queryFn: () => load(mappingId!),
    enabled: !!mappingId,
  });
  return (
    <Modal open={!!mappingId} onCancel={onClose} footer={null} destroyOnHidden title={`Mapping History · ${mappingId ?? ''}`}>
      <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
        {isLoading ? (
          <LoadingState height={160} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : data.length === 0 ? (
          <EmptyState compact title="ยังไม่มีประวัติ" />
        ) : (
          <Timeline
            style={{ paddingTop: 12 }}
            items={data.map((h) => ({
              key: h.id,
              color: '#1E3A5F',
              content: (
                <>
                  <Typography.Text strong>{h.action}</Typography.Text>
                  <div style={{ overflowWrap: 'anywhere' }}>
                    {h.oldValue && (
                      <>
                        <Typography.Text delete type="secondary">{h.oldValue}</Typography.Text>
                        {' → '}
                      </>
                    )}
                    {h.newValue ?? '(ว่าง)'}
                  </div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{formatDateTime(h.changedAt)} · {h.changedBy}</Typography.Text>
                </>
              ),
            }))}
          />
        )}
      </div>
    </Modal>
  );
};
