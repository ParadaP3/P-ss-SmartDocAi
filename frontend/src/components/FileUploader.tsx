import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Button, Flex, Image, Progress, Tag, Tooltip, Typography } from 'antd';
import { FileImage, FileText, Trash2, UploadCloud, X } from 'lucide-react';
import { formatFileSize } from '@/utils/format';
import { sha256File } from '@/utils/hash';

export type UploadItemStatus = 'hashing' | 'ready' | 'invalid' | 'duplicate' | 'uploading' | 'done' | 'error' | 'canceled';

export interface UploadItem<R = unknown> {
  uid: string;
  file: File;
  previewUrl?: string;
  sha256?: string;
  status: UploadItemStatus;
  progress: number;
  message?: string;
  /** message เป็นคำเตือน (ยังอัปโหลดได้) ไม่ใช่ข้อผิดพลาด */
  warning?: boolean;
  result?: R;
}

/**
 * ผลตรวจไฟล์ซ้ำกับข้อมูลในระบบ
 * - string = ซ้ำ ห้ามอัปโหลด
 * - { warning } = ซ้ำกับเอกสารที่อัปโหลดซ้ำได้ (เช่น เคยถูก Reject) แสดงคำเตือนแล้วอัปโหลดต่อได้
 * - undefined = ไม่ซ้ำ
 */
export type DuplicateCheckResult = string | { warning: string } | undefined;

interface Props<R> {
  /** นามสกุลที่รองรับ (ตัวพิมพ์เล็ก ไม่มีจุด) */
  accept?: string[];
  maxSizeMb?: number;
  /** ตรวจไฟล์ซ้ำกับข้อมูลในระบบ (ดู DuplicateCheckResult) */
  checkDuplicate?: (sha256: string) => Promise<DuplicateCheckResult>;
  /** ส่งไฟล์ขึ้นระบบ เรียกหลัง progress จำลองถึง 90% */
  onUpload: (file: File, sha256: string) => Promise<R>;
  onUploaded?: (result: R, item: UploadItem<R>) => void;
  disabled?: boolean;
}

const STATUS_TAG: Record<UploadItemStatus, { color: string; label: string }> = {
  hashing: { color: 'processing', label: 'กำลังตรวจสอบ' },
  ready: { color: 'blue', label: 'พร้อมอัปโหลด' },
  invalid: { color: 'error', label: 'ไม่ถูกต้อง' },
  duplicate: { color: 'warning', label: 'ไฟล์ซ้ำ' },
  uploading: { color: 'processing', label: 'กำลังอัปโหลด' },
  done: { color: 'success', label: 'สำเร็จ' },
  error: { color: 'error', label: 'ผิดพลาด' },
  canceled: { color: 'default', label: 'ยกเลิกแล้ว' },
};

const extOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
let uidSeq = 0;

/** Reusable File Uploader — Drag & Drop, หลายไฟล์, ตรวจชนิด/ขนาด, SHA256 ซ้ำ, Preview, Progress, Cancel/Remove */
export const FileUploader = <R,>({
  accept = ['pdf', 'jpg', 'jpeg', 'png'],
  maxSizeMb = 20,
  checkDuplicate,
  onUpload,
  onUploaded,
  disabled,
}: Props<R>) => {
  const [items, setItems] = useState<UploadItem<R>[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  /** uid ที่ถูกยกเลิกระหว่างอัปโหลด */
  const canceled = useRef(new Set<string>());
  const timers = useRef(new Map<string, ReturnType<typeof setInterval>>());

  const patch = (uid: string, p: Partial<UploadItem<R>>) =>
    setItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, ...p } : it)));

  // ล้าง object URL และ timer เมื่อออกจากหน้า
  useEffect(
    () => () => {
      itemsRef.current.forEach((it) => it.previewUrl && URL.revokeObjectURL(it.previewUrl));
      timers.current.forEach((t) => clearInterval(t));
    },
    [],
  );

  const addFiles = async (list: FileList | File[]) => {
    const files = Array.from(list);
    const added: UploadItem<R>[] = files.map((file) => {
      const ext = extOf(file.name);
      const uid = `f${++uidSeq}`;
      let message: string | undefined;
      if (!accept.includes(ext)) message = `ไม่รองรับไฟล์ .${ext || '?'} (รองรับ ${accept.map((a) => a.toUpperCase()).join(', ')})`;
      else if (file.size > maxSizeMb * 1024 * 1024) message = `ขนาดไฟล์เกิน ${maxSizeMb} MB`;
      else if (file.size === 0) message = 'ไฟล์ว่างเปล่า';
      return {
        uid,
        file,
        previewUrl: !message && ['jpg', 'jpeg', 'png', 'pdf'].includes(ext) ? URL.createObjectURL(file) : undefined,
        status: message ? 'invalid' : 'hashing',
        progress: 0,
        message,
      };
    });
    setItems((prev) => [...prev, ...added]);

    for (const it of added.filter((x) => x.status === 'hashing')) {
      try {
        const sha = await sha256File(it.file);
        const dupLocal = itemsRef.current.find(
          (o) => o.uid !== it.uid && o.sha256 === sha && !['invalid', 'duplicate', 'canceled', 'error', 'done'].includes(o.status),
        );
        if (dupLocal) {
          patch(it.uid, { sha256: sha, status: 'duplicate', message: `ซ้ำกับไฟล์ที่เลือก: ${dupLocal.file.name}` });
          continue;
        }
        const dupRemote = checkDuplicate ? await checkDuplicate(sha) : undefined;
        if (typeof dupRemote === 'string') patch(it.uid, { sha256: sha, status: 'duplicate', message: dupRemote });
        else if (dupRemote) patch(it.uid, { sha256: sha, status: 'ready', message: dupRemote.warning, warning: true });
        else patch(it.uid, { sha256: sha, status: 'ready' });
        // อัปเดต ref ทันทีเพื่อให้ไฟล์ถัดไปตรวจซ้ำได้
        itemsRef.current = itemsRef.current.map((o) => (o.uid === it.uid ? { ...o, sha256: sha } : o));
      } catch {
        patch(it.uid, { status: 'error', message: 'คำนวณ SHA256 ไม่สำเร็จ' });
      }
    }
  };

  const stopTimer = (uid: string) => {
    const t = timers.current.get(uid);
    if (t) clearInterval(t);
    timers.current.delete(uid);
  };

  const uploadOne = (it: UploadItem<R>) =>
    new Promise<void>((resolve) => {
      canceled.current.delete(it.uid);
      // คำเตือนไฟล์ซ้ำยังแสดงอยู่ระหว่างอัปโหลด ข้อความอื่นล้างออก
      patch(it.uid, it.warning ? { status: 'uploading', progress: 0 } : { status: 'uploading', progress: 0, message: undefined });
      let progress = 0;
      const t = setInterval(async () => {
        if (canceled.current.has(it.uid)) {
          stopTimer(it.uid);
          return resolve();
        }
        progress = Math.min(90, progress + 8 + Math.random() * 14);
        patch(it.uid, { progress: Math.round(progress) });
        if (progress < 90) return;
        stopTimer(it.uid);
        try {
          const result = await onUpload(it.file, it.sha256!);
          if (canceled.current.has(it.uid)) return resolve();
          const done = { ...it, status: 'done' as const, progress: 100, result };
          patch(it.uid, { status: 'done', progress: 100, result });
          onUploaded?.(result, done);
        } catch (e) {
          patch(it.uid, { status: 'error', warning: false, message: e instanceof Error ? e.message : 'อัปโหลดไม่สำเร็จ' });
        }
        resolve();
      }, 180);
      timers.current.set(it.uid, t);
    });

  const startUpload = async () => {
    const ready = items.filter((i) => i.status === 'ready' || i.status === 'canceled' || (i.status === 'error' && i.sha256));
    await Promise.all(ready.map(uploadOne));
  };

  const cancel = (uid: string) => {
    canceled.current.add(uid);
    stopTimer(uid);
    patch(uid, { status: 'canceled', progress: 0, warning: false, message: 'ยกเลิกการอัปโหลด' });
  };

  const cancelAll = () => items.filter((i) => i.status === 'uploading' && i.progress < 90).forEach((i) => cancel(i.uid));

  const remove = (uid: string) => {
    const it = items.find((i) => i.uid === uid);
    if (it?.previewUrl) URL.revokeObjectURL(it.previewUrl);
    canceled.current.add(uid);
    stopTimer(uid);
    setItems((prev) => prev.filter((i) => i.uid !== uid));
  };

  const clearFinished = () => items.filter((i) => ['done', 'invalid', 'duplicate'].includes(i.status)).forEach((i) => remove(i.uid));

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!disabled && e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  };

  const uploadable = items.filter((i) => i.status === 'ready' || i.status === 'canceled' || (i.status === 'error' && i.sha256)).length;
  const uploading = items.some((i) => i.status === 'uploading');
  const hashing = items.some((i) => i.status === 'hashing');

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        style={{
          border: `2px dashed ${dragOver ? '#1D4ED8' : '#CBD5E1'}`,
          background: dragOver ? '#EFF6FF' : '#F8FAFC',
          borderRadius: 12,
          padding: '36px 16px',
          textAlign: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'all .15s',
        }}
      >
        <UploadCloud size={40} color={dragOver ? '#1D4ED8' : '#64748B'} />
        <Typography.Title level={5} style={{ margin: '8px 0 4px' }}>
          ลากไฟล์มาวางที่นี่ หรือ <span style={{ color: '#1D4ED8' }}>เลือกไฟล์</span>
        </Typography.Title>
        <Typography.Text type="secondary">
          รองรับ {accept.map((a) => a.toUpperCase()).join(', ')} · สูงสุด {maxSizeMb} MB ต่อไฟล์ · เลือกได้หลายไฟล์
        </Typography.Text>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={accept.map((a) => `.${a}`).join(',')}
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <>
          <Flex justify="space-between" align="center" wrap gap={8} style={{ margin: '20px 0 12px' }}>
            <Typography.Text strong>ไฟล์ที่เลือก ({items.length})</Typography.Text>
            <Flex gap={8} wrap>
              <Button onClick={clearFinished} disabled={uploading}>ล้างรายการที่เสร็จแล้ว</Button>
              <Button danger icon={<X size={16} />} onClick={cancelAll} disabled={!uploading}>ยกเลิกการอัปโหลด</Button>
              <Button type="primary" icon={<UploadCloud size={16} />} onClick={startUpload} disabled={!uploadable || uploading || hashing || disabled}>
                เริ่มอัปโหลด{uploadable ? ` (${uploadable})` : ''}
              </Button>
            </Flex>
          </Flex>

          <Flex vertical gap={10}>
            {items.map((it) => {
              const ext = extOf(it.file.name);
              const isImg = ['jpg', 'jpeg', 'png'].includes(ext);
              const tag = STATUS_TAG[it.status];
              return (
                <Flex
                  key={it.uid}
                  gap={12}
                  align="center"
                  style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: 10, background: '#fff' }}
                >
                  <div style={{ width: 56, height: 56, borderRadius: 8, overflow: 'hidden', background: '#F1F5F9', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
                    {isImg && it.previewUrl ? (
                      <Image src={it.previewUrl} width={56} height={56} style={{ objectFit: 'cover' }} alt={it.file.name} />
                    ) : ext === 'pdf' && it.previewUrl ? (
                      <Tooltip title="เปิดดูตัวอย่าง PDF">
                        <a href={it.previewUrl} target="_blank" rel="noreferrer" aria-label={`ดูตัวอย่าง ${it.file.name}`}>
                          <FileText size={28} color="#B91C1C" />
                        </a>
                      </Tooltip>
                    ) : isImg ? (
                      <FileImage size={28} color="#64748B" />
                    ) : (
                      <FileText size={28} color="#64748B" />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Flex justify="space-between" gap={8} align="center">
                      <Typography.Text strong ellipsis style={{ maxWidth: '100%' }}>
                        {it.file.name}
                      </Typography.Text>
                      <Tag color={tag.color} style={{ marginInlineEnd: 0 }}>{tag.label}</Tag>
                    </Flex>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {ext.toUpperCase() || '-'} · {formatFileSize(it.file.size)}
                      {it.sha256 && <> · SHA256 {it.sha256.slice(0, 12)}…</>}
                    </Typography.Text>
                    {(it.status === 'uploading' || it.status === 'done') && (
                      <Progress percent={it.progress} size="small" status={it.status === 'done' ? 'success' : 'active'} style={{ margin: 0 }} />
                    )}
                    {it.message && (
                      <Typography.Text
                        type={it.status === 'canceled' ? 'secondary' : it.warning ? 'warning' : 'danger'}
                        style={{ display: 'block', fontSize: 12 }}
                      >
                        {it.message}
                      </Typography.Text>
                    )}
                  </div>
                  {it.status === 'uploading' ? (
                    <Tooltip title="ยกเลิก">
                      <Button icon={<X size={16} />} onClick={() => cancel(it.uid)} disabled={it.progress >= 90} aria-label="ยกเลิก" />
                    </Tooltip>
                  ) : (
                    <Tooltip title="ลบออกจากรายการ">
                      <Button icon={<Trash2 size={16} />} onClick={() => remove(it.uid)} aria-label="ลบ" />
                    </Tooltip>
                  )}
                </Flex>
              );
            })}
          </Flex>
        </>
      )}
    </div>
  );
};
