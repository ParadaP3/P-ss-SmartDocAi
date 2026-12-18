import dayjs from 'dayjs';

export const formatDate = (iso?: string) => (iso ? dayjs(iso).format('DD/MM/YYYY') : '-');

export const formatDateTime = (iso?: string) => (iso ? dayjs(iso).format('DD/MM/YYYY HH:mm') : '-');

export const formatRelative = (iso: string) => {
  const diffMin = dayjs().diff(dayjs(iso), 'minute');
  if (diffMin < 1) return 'เมื่อสักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชั่วโมงที่แล้ว`;
  return `${Math.floor(diffHr / 24)} วันที่แล้ว`;
};

const moneyFmt = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatMoney = (n?: number, currency = 'THB') =>
  n === undefined || n === null ? '-' : `${moneyFmt.format(n)} ${currency}`;

export const formatNumber = (n: number) => new Intl.NumberFormat('th-TH').format(n);

export const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

export const formatDuration = (sec?: number) => {
  if (sec === undefined) return '-';
  if (sec < 60) return `${sec} วินาที`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m} นาที ${s} วินาที` : `${m} นาที`;
};
