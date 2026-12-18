export interface CsvColumn<T> {
  title: string;
  value: (row: T) => string | number | undefined | null;
}

const escape = (v: string | number | undefined | null) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Export ข้อมูลเป็น CSV (มี BOM เพื่อให้ Excel อ่านภาษาไทยได้) */
export const exportCsv = <T,>(fileName: string, columns: CsvColumn<T>[], rows: T[]) => {
  const lines = [columns.map((c) => escape(c.title)).join(','), ...rows.map((r) => columns.map((c) => escape(c.value(r))).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
