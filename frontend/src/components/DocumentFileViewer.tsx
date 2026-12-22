import { useEffect, useState } from 'react';
import type { PoDocument } from '@/types';
import { documentService } from '@/services/document.service';
import { DocumentViewer } from './DocumentViewer';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';

interface Props {
  doc: PoDocument;
}

type FileState = { docId: string; url?: string; error?: unknown };

/**
 * แสดงไฟล์ต้นฉบับของเอกสาร
 * - Backend จริง: โหลดจาก GET /documents/:id/file เป็น Blob (แนบ Bearer token) แล้วคืน Object URL เมื่อออกจากหน้า
 * - Mock: ใช้ไฟล์ตัวอย่างหรือไฟล์ที่อัปโหลดในเซสชันนี้เหมือนเดิม
 */
export const DocumentFileViewer = ({ doc }: Props) => {
  const [file, setFile] = useState<FileState>();

  useEffect(() => {
    let alive = true;
    let created: string | undefined;
    documentService
      .loadFileUrl(doc)
      .then(({ url, revoke }) => {
        if (revoke) created = url;
        if (alive) setFile({ docId: doc.id, url });
        else if (created) URL.revokeObjectURL(created);
      })
      .catch((error: unknown) => {
        if (alive) setFile({ docId: doc.id, error });
      });
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
    // โหลดใหม่เมื่อเปลี่ยนเอกสารเท่านั้น (ไฟล์ของเอกสารไม่เปลี่ยน)
  }, [doc.id]);

  const current = file?.docId === doc.id ? file : undefined;
  if (!current) return <LoadingState tip="กำลังโหลดเอกสาร..." />;
  if (current.error) return <ErrorState title="ไม่สามารถโหลดไฟล์เอกสารได้" error={current.error} />;
  return <DocumentViewer url={current.url} fileName={doc.fileName} fileType={doc.fileType} />;
};

export default DocumentFileViewer;
