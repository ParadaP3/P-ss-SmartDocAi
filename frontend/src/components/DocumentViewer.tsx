import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Divider, Flex, Tooltip, Typography } from 'antd';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize,
  Minimize,
  MoveHorizontal,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Document, Page, pdfjs } from 'react-pdf';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

interface Props {
  /** URL ของไฟล์ (PDF หรือรูปภาพ) */
  url?: string;
  fileName: string;
  /** ประเภทไฟล์ตามเอกสาร — ถ้าไม่ระบุจะดูจากนามสกุลของ url */
  fileType?: string;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
const PAD = 16;

const isPdf = (url: string, fileType?: string) => (fileType ? fileType.toUpperCase() === 'PDF' : /\.pdf($|\?)/i.test(url));

/**
 * ชื่อไฟล์ตอนดาวน์โหลด
 * - blob: URL (ไฟล์จาก Backend หรือที่เพิ่งอัปโหลด) ไม่มีนามสกุลใน URL ใช้ชื่อเดิมของเอกสาร (API_CONTRACT.md ข้อ 5 #5)
 * - URL ปกติ (ไฟล์ตัวอย่างของ Mock เช่น .svg) ใช้นามสกุลตาม URL เหมือนเดิม
 */
const downloadFileName = (fileName: string, url?: string, fileType?: string) => {
  if (!url) return fileName;
  if (url.startsWith('blob:')) {
    return /\.[A-Za-z0-9]{2,5}$/.test(fileName) ? fileName : `${fileName}.${fileType?.toLowerCase() ?? 'bin'}`;
  }
  return `${fileName.replace(/\.[^.]+$/, '')}.${url.split('.').pop()?.split('?')[0] ?? 'bin'}`;
};

/** แสดงเอกสารต้นฉบับ PDF / รูปภาพ พร้อม page nav, zoom, rotate, fit width, full screen, download */
export const DocumentViewer = ({ url, fileName, fileType }: Props) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [areaWidth, setAreaWidth] = useState(600);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  /** zoom สัมพัทธ์กับความกว้างพื้นที่แสดงผล (1 = Fit Width) */
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [imgRatio, setImgRatio] = useState(1.3);
  const [imgError, setImgError] = useState(false);

  /** ไฟล์ PDF ที่โหลดแล้ว (blob ว่าง = โหลดไม่สำเร็จ) เก็บคู่กับ url เพื่อไม่ให้แสดงไฟล์ของเอกสารก่อนหน้า */
  const [loaded, setLoaded] = useState<{ url: string; blob?: Blob }>();

  const pdf = url ? isPdf(url, fileType) : false;
  const pdfFile = loaded?.url === url ? loaded : undefined;

  // โหลดไฟล์เองแทนการส่ง url ให้ pdf.js เพราะ pdf.js จะโยน "Worker was terminated" ถ้าออกจากหน้าก่อนโหลดเสร็จ
  useEffect(() => {
    if (!url || !pdf) return;
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (!ctrl.signal.aborted) setLoaded({ url, blob });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoaded({ url });
      });
    return () => ctrl.abort();
  }, [url, pdf]);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setAreaWidth(Math.max(200, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    setPage(1);
    setNumPages(0);
    setZoom(1);
    setRotation(0);
    setImgError(false);
  }, [url]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen();
  }, []);

  const renderWidth = Math.round((areaWidth - PAD * 2) * zoom);
  const totalPages = pdf ? numPages : 1;
  const downloadName = downloadFileName(fileName, url, fileType);

  const tool = (title: string, icon: ReactNode, onClick: () => void, disabled = false) => (
    <Tooltip title={title}>
      <Button type="text" size="small" icon={icon} onClick={onClick} disabled={disabled || !url} aria-label={title} />
    </Tooltip>
  );

  const renderImage = () => {
    const sideways = rotation % 180 !== 0;
    // ขนาดภาพหลังหมุน: ให้ความกว้างที่มองเห็น = renderWidth
    const imgW = sideways ? renderWidth / imgRatio : renderWidth;
    const imgH = sideways ? renderWidth : renderWidth * imgRatio;
    const boxH = sideways ? imgW : imgH;
    if (imgError) return <ErrorState title="ไม่สามารถแสดงรูปภาพได้" />;
    return (
      <div style={{ position: 'relative', width: renderWidth, height: boxH, margin: '0 auto' }}>
        <img
          src={url}
          alt={fileName}
          onLoad={(e) => setImgRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth || 1.3)}
          onError={() => setImgError(true)}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: imgW,
            height: imgH,
            transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
            background: '#fff',
          }}
        />
      </div>
    );
  };

  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#EEF1F5' }}>
      <Flex align="center" justify="space-between" wrap gap={4} style={{ padding: '6px 10px', background: '#fff', borderBottom: '1px solid #E4E8EE' }}>
        <Flex align="center" gap={2}>
          {tool('หน้าก่อนหน้า', <ChevronLeft size={16} />, () => setPage((p) => Math.max(1, p - 1)), page <= 1)}
          <Typography.Text style={{ fontSize: 13, minWidth: 64, textAlign: 'center' }}>
            {totalPages ? `${page} / ${totalPages}` : '- / -'}
          </Typography.Text>
          {tool('หน้าถัดไป', <ChevronRight size={16} />, () => setPage((p) => Math.min(totalPages, p + 1)), page >= totalPages)}
          <Divider orientation="vertical" />
          {tool('ย่อ (Zoom Out)', <ZoomOut size={16} />, () => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP)), zoom <= ZOOM_MIN)}
          <Typography.Text style={{ fontSize: 13, minWidth: 44, textAlign: 'center' }}>{Math.round(zoom * 100)}%</Typography.Text>
          {tool('ขยาย (Zoom In)', <ZoomIn size={16} />, () => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP)), zoom >= ZOOM_MAX)}
          {tool('พอดีความกว้าง (Fit Width)', <MoveHorizontal size={16} />, () => setZoom(1))}
          {tool('หมุน 90°', <RotateCw size={16} />, () => setRotation((r) => (r + 90) % 360))}
        </Flex>
        <Flex align="center" gap={2}>
          {tool(fullscreen ? 'ออกจากเต็มจอ' : 'เต็มจอ (Full Screen)', fullscreen ? <Minimize size={16} /> : <Maximize size={16} />, toggleFullscreen)}
          <Tooltip title="ดาวน์โหลดเอกสารต้นฉบับ">
            <Button type="text" size="small" icon={<Download size={16} />} href={url} download={downloadName} disabled={!url} aria-label="ดาวน์โหลด" />
          </Tooltip>
        </Flex>
      </Flex>

      <div ref={areaRef} style={{ flex: 1, overflow: 'auto', padding: PAD }}>
        {!url ? (
          <EmptyState title="ไม่มีไฟล์เอกสารต้นฉบับ" description="เอกสารนี้ไม่มีไฟล์ตัวอย่างในระบบจำลอง" />
        ) : pdf && !pdfFile ? (
          <LoadingState tip="กำลังโหลดเอกสาร..." />
        ) : pdf && !pdfFile?.blob ? (
          <ErrorState title="ไม่สามารถเปิดไฟล์ PDF ได้" />
        ) : pdf ? (
          <Document
            file={pdfFile?.blob}
            onLoadSuccess={({ numPages: n }) => setNumPages(n)}
            loading={<LoadingState tip="กำลังโหลดเอกสาร..." />}
            error={<ErrorState title="ไม่สามารถเปิดไฟล์ PDF ได้" />}
            noData={<EmptyState title="ไม่มีข้อมูลเอกสาร" />}
          >
            <div style={{ width: 'fit-content', margin: '0 auto', boxShadow: '0 2px 12px rgba(0,0,0,0.15)' }}>
              <Page
                pageNumber={page}
                width={renderWidth}
                rotate={rotation}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                loading={<LoadingState height={renderWidth * 1.4} />}
              />
            </div>
          </Document>
        ) : (
          renderImage()
        )}
      </div>
    </div>
  );
};

export default DocumentViewer;
