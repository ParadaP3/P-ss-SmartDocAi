/**
 * สร้าง PDF จริงขนาดเล็ก (1 หน้า ฟอนต์ Helvetica) ที่มีข้อความตามที่ส่งมา ใช้ทดสอบ pdf-parse และ worker
 * ข้อความเป็นข้อมูลสมมติเท่านั้น ไม่ใช่เอกสารลูกค้า lines ว่าง = PDF ที่ไม่มีข้อความ (เหมือนภาพสแกน)
 * tag ทำให้ SHA256 ไม่ซ้ำกันในแต่ละครั้ง
 */
export function textPdf(lines: string[], tag = `${Date.now()}-${Math.random()}`): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const content = lines.length
    ? `BT /F1 11 Tf 50 780 Td 14 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`
    : '';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  ];
  let out = `%PDF-1.4\n% test ${tag}\n`;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
