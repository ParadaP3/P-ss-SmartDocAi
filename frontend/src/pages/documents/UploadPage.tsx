import { useState } from 'react';
import { App, Button, Card, Col, Flex, Row, Typography } from 'antd';
import { FileStack } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { PoDocument } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { FileUploader, type DuplicateCheckResult } from '@/components/FileUploader';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { PATHS } from '@/constants/routes';
import { documentService } from '@/services/document.service';
import { settingsService } from '@/services/settings.service';
import { formatFileSize } from '@/utils/format';

/** SCREEN 03 — Upload Document */
const UploadPage = () => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: settingsService.get });
  const accept = (settings?.document.allowedFileTypes ?? ['PDF', 'JPG', 'JPEG', 'PNG']).map((t) => t.toLowerCase());
  const maxMb = settings?.document.maxFileSizeMb ?? 20;
  const [uploaded, setUploaded] = useState<PoDocument[]>([]);

  /** ซ้ำกับเอกสารที่ยังมีผล = ห้ามอัปโหลด, ซ้ำเฉพาะกับเอกสารที่ถูก Reject หรือยกเลิกแล้ว = เตือนแล้วอัปโหลดต่อได้ (Backend ตรวจซ้ำอีกครั้ง) */
  const checkDuplicate = async (sha: string): Promise<DuplicateCheckResult> => {
    const doc = await documentService.findBySha256(sha);
    if (!doc) return undefined;
    if (doc.status === 'REJECTED') return { warning: `ไฟล์นี้เคยอัปโหลดเป็น ${doc.id} ซึ่งถูก Reject แล้ว อัปโหลดซ้ำได้` };
    if (doc.status === 'CANCELLED') return { warning: `ไฟล์นี้เคยอัปโหลดเป็น ${doc.id} ซึ่งถูกยกเลิกแล้ว อัปโหลดซ้ำได้` };
    return `ไฟล์นี้มีอยู่ในระบบแล้ว (${doc.id} · ${doc.status})`;
  };

  const upload = (file: File, sha256: string) =>
    documentService.upload({ fileName: file.name, fileType: file.name.split('.').pop() ?? '', fileSize: file.size, sha256 }, file);

  return (
    <>
      <PageHeader
        title="Upload Document"
        subtitle="อัปโหลดใบสั่งซื้อ (PO) จากลูกค้าเพื่อให้ระบบอ่านข้อมูลและสร้าง Sales Order"
        extra={
          <Button icon={<FileStack size={16} />} onClick={() => navigate(PATHS.documents)}>
            ไปที่รายการเอกสาร
          </Button>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Card>
            <FileUploader<PoDocument>
              accept={accept}
              maxSizeMb={maxMb}
              disabled={!settings}
              checkDuplicate={checkDuplicate}
              onUpload={upload}
              onUploaded={(doc) => {
                setUploaded((prev) => [doc, ...prev]);
                // Mock รีเฟรชผ่าน mockStore.subscribe อยู่แล้ว Backend จริงต้องสั่งโหลดรายการเอกสารใหม่
                void queryClient.invalidateQueries({ queryKey: ['documents'] });
                message.success(`อัปโหลด ${doc.fileName} สำเร็จ (${doc.id})`);
              }}
            />
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="อัปโหลดสำเร็จในรอบนี้" styles={{ body: { paddingTop: 8 } }}>
            {uploaded.length === 0 ? (
              <EmptyState compact title="ยังไม่มีเอกสารที่อัปโหลด" />
            ) : (
              uploaded.map((d, i) => (
                <Flex
                  key={d.id}
                  justify="space-between"
                  align="center"
                  gap={8}
                  style={{ padding: '10px 0', borderTop: i ? '1px solid #F0F0F0' : undefined }}
                >
                  <div style={{ minWidth: 0 }}>
                    <Typography.Text strong style={{ display: 'block' }}>{d.id}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
                      {d.fileName} · {formatFileSize(d.fileSize)}
                    </Typography.Text>
                  </div>
                  <StatusBadge status={d.status} size="small" />
                </Flex>
              ))
            )}
            {uploaded.length > 0 && (
              <Button block style={{ marginTop: 12 }} onClick={() => navigate(`${PATHS.documents}?status=NEW,QUEUED`)}>
                ดูเอกสารสถานะ NEW / QUEUED
              </Button>
            )}
          </Card>
          <Card title="ข้อกำหนดไฟล์" style={{ marginTop: 16 }}>
            <Typography.Paragraph style={{ marginBottom: 0 }}>
              <ul style={{ paddingInlineStart: 18, margin: 0 }}>
                <li>รองรับ {accept.map((a) => a.toUpperCase()).join(', ')}</li>
                <li>ขนาดไม่เกิน {maxMb} MB ต่อไฟล์</li>
                <li>ระบบตรวจไฟล์ซ้ำด้วย SHA256 ทั้งไฟล์ที่เลือกและเอกสารในระบบ</li>
                <li>เอกสารที่อัปโหลดสำเร็จจะมีสถานะ QUEUED เพื่อรอประมวลผล</li>
              </ul>
            </Typography.Paragraph>
          </Card>
        </Col>
      </Row>
    </>
  );
};

export default UploadPage;
