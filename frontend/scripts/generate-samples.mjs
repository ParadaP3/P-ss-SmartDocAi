/**
 * สร้างไฟล์เอกสาร PO ตัวอย่างสำหรับ Mock Data ไว้ใน public/samples/
 * - PDF (ข้อความภาษาอังกฤษ เพราะใช้ฟอนต์มาตรฐาน Helvetica ที่ไม่รองรับภาษาไทย)
 * - SVG สำหรับเอกสารประเภทรูปภาพ
 * ข้อมูลทั้งหมดเป็นข้อมูลสมมติ ไม่ใช่ข้อมูลลูกค้าจริง
 *
 * รายการด้านล่างต้องสอดคล้องกับ DOC_SPECS ใน src/mocks/seed.ts (ใช้จำนวน/ราคาที่ "ถูกต้อง" ตามต้นฉบับ)
 * วิธีรัน: node scripts/generate-samples.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'samples');
mkdirSync(OUT, { recursive: true });

const CUSTOMERS = [
  { code: 'C10001', name: 'Sample Industrial Co., Ltd.', tax: '0105500000011' },
  { code: 'C10002', name: 'Siam Demo Trading Co., Ltd.', tax: '0105500000022' },
  { code: 'C10003', name: 'Demo Retail Co., Ltd.', tax: '0105500000033' },
  { code: 'C10004', name: 'Trial Wholesale Co., Ltd.', tax: '0105500000044' },
  { code: 'C10005', name: 'Sample Foods Industry Co., Ltd.', tax: '0105500000055' },
  { code: 'C10006', name: 'Example Engineering Co., Ltd.', tax: '0105500000066' },
  { code: 'C10007', name: 'Mockup Hardware Co., Ltd.', tax: '0105500000077' },
  { code: 'C10008', name: 'Mock Chemicals Co., Ltd.', tax: '0105500000088' },
  { code: 'C10009', name: 'Placeholder Packaging Co., Ltd.', tax: '0105500000099' },
  { code: 'C10010', name: 'Sample Medical Co., Ltd.', tax: '0105500000100' },
];

const ITEMS = [
  { code: 'FG-1001', name: 'Stainless screw M6 x 20 mm', th: 'สกรูสแตนเลส M6 x 20 mm', uom: 'BOX', price: 350 },
  { code: 'FG-1002', name: 'Hex nut M6', th: 'น็อตหกเหลี่ยม M6', uom: 'BOX', price: 180 },
  { code: 'FG-1003', name: 'Spring washer M6', th: 'แหวนรองสปริง M6', uom: 'BOX', price: 95 },
  { code: 'FG-2001', name: 'PVC pipe 1/2 in. 4 m', th: 'ท่อ PVC 1/2 นิ้ว ยาว 4 ม.', uom: 'PCS', price: 62 },
  { code: 'FG-2002', name: 'PVC straight coupling 1/2 in.', th: 'ข้อต่อตรง PVC 1/2 นิ้ว', uom: 'PCS', price: 8.5 },
  { code: 'FG-3001', name: 'THW wire 2.5 sq.mm. (100 m)', th: 'สายไฟ THW 2.5 sq.mm.', uom: 'ROLL', price: 1450 },
  { code: 'FG-3002', name: 'Circuit breaker 2P 32A', th: 'เบรกเกอร์ 2P 32A', uom: 'PCS', price: 420 },
  { code: 'PK-4001', name: 'Corrugated box 5-ply size A', th: 'กล่องกระดาษลูกฟูก 5 ชั้น ขนาด A', uom: 'PCS', price: 24 },
  { code: 'PK-4002', name: 'OPP tape 2 in.', th: 'เทปกาว OPP 2 นิ้ว', uom: 'ROLL', price: 28 },
  { code: 'PK-4003', name: 'Stretch film 50 cm', th: 'ฟิล์มยืดพันพาเลท 50 cm', uom: 'ROLL', price: 210 },
  { code: 'CH-5001', name: 'Multi-purpose cleaner 5 L', th: 'น้ำยาทำความสะอาด 5 ลิตร', uom: 'GAL', price: 320 },
  { code: 'CH-5002', name: 'Alcohol 70% 1 L', th: 'แอลกอฮอล์ 70% 1 ลิตร', uom: 'BTL', price: 115 },
  { code: 'SF-6001', name: 'Nitrile gloves (100 pcs)', th: 'ถุงมือไนไตรล์ (100 ชิ้น)', uom: 'BOX', price: 260 },
  { code: 'SF-6002', name: 'Face mask 3-ply (50 pcs)', th: 'หน้ากากอนามัย (50 ชิ้น)', uom: 'BOX', price: 85 },
  { code: 'SV-9001', name: 'Delivery service', th: 'ค่าบริการขนส่ง', uom: 'JOB', price: 500 },
  { code: 'FG-1004', name: 'Self-drilling screw #8 x 1 in.', uom: 'BOX', price: 145 },
  { code: 'FG-1005', name: 'Plastic wall plug #7 (100 pcs)', uom: 'BOX', price: 40 },
  { code: 'FG-2003', name: 'PVC elbow 90 deg 1/2 in.', uom: 'PCS', price: 9.5 },
  { code: 'FG-2004', name: 'PVC ball valve 1/2 in.', uom: 'PCS', price: 55 },
  { code: 'FG-3003', name: 'Double socket outlet, grounded', uom: 'PCS', price: 78 },
  { code: 'FG-3004', name: 'LED bulb 12W', uom: 'PCS', price: 65 },
  { code: 'FG-3005', name: 'Cable trunking 25 x 25 mm 2 m', uom: 'PCS', price: 48 },
  { code: 'PK-4004', name: 'Corrugated box 3-ply size B', uom: 'PCS', price: 14 },
  { code: 'PK-4005', name: 'Bubble wrap 65 cm x 100 m', uom: 'ROLL', price: 390 },
  { code: 'CH-5003', name: 'Hand wash 5 L', uom: 'GAL', price: 285 },
  { code: 'CH-5004', name: 'Multi-purpose lubricant 400 ml', uom: 'BTL', price: 135 },
  { code: 'SF-6003', name: 'Safety helmet', uom: 'PCS', price: 190 },
  { code: 'SF-6004', name: 'Safety glasses', uom: 'PCS', price: 75 },
  { code: 'SF-6005', name: 'Safety shoes', uom: 'SET', price: 890 },
  { code: 'SV-9002', name: 'Installation service', uom: 'JOB', price: 1200 },
];

/** n = ลำดับเอกสาร (DOC-2026-000n), type, customer index, lines [itemIdx, qty] */
const DOCS = [
  { n: 1, type: 'pdf', c: 0, lines: [[0, 20], [1, 20], [2, 10]] },
  { n: 2, type: 'pdf', c: 1, lines: [[3, 150], [4, 300]] },
  { n: 3, type: 'pdf', c: 2, lines: [[7, 500], [8, 120], [9, 20]] },
  { n: 4, type: 'pdf', c: 4, lines: [[10, 12], [11, 48], [12, 30]] },
  { n: 5, type: 'pdf', c: 5, lines: [[5, 8], [6, 25], [14, 1]] },
  { n: 6, type: 'svg', c: 6, lines: [[0, 40], [1, 40]] },
  { n: 7, type: 'pdf', c: 3, lines: [[3, 80], [4, 160], [14, 1]] },
  { n: 8, type: 'pdf', c: 7, lines: [[10, 20], [11, 60]] },
  { n: 9, type: 'pdf', c: 0, lines: [[0, 10], [1, 10], [2, 5]] }, // เคส AI อ่าน Quantity บรรทัดที่ 2 ผิด (10 → 100)
  { n: 10, type: 'svg', c: 8, lines: [[7, 1000], [8, 200], [9, 15]] }, // เคส AI อ่าน UnitPrice บรรทัดที่ 1 ผิด
  { n: 11, type: 'pdf', c: 9, lines: [[12, 50], [13, 100]] },
  { n: 12, type: 'pdf', c: 1, lines: [[3, 40], [4, 80]] },
  { n: 13, type: 'pdf', c: 4, lines: [[10, 6], [11, 24]] },
  { n: 14, type: 'svg', c: 5, lines: [[10, 5]], blurry: true },
  { n: 15, type: 'pdf', c: 2, lines: [[7, 300], [9, 10]] },
  { n: 16, type: 'pdf', c: 7, lines: [[24, 20], [25, 48]] },
  { n: 17, type: 'pdf', c: 3, lines: [[17, 200], [18, 60]] },
  { n: 18, type: 'pdf', c: 5, lines: [[19, 80], [20, 120], [21, 50]] },
  { n: 19, type: 'pdf', c: 8, lines: [[22, 1500], [23, 12]] },
  { n: 20, type: 'pdf', c: 9, lines: [[26, 30], [27, 60]] },
  { n: 21, type: 'pdf', c: 0, lines: [[15, 40], [16, 60]] },
  { n: 22, type: 'pdf', c: 6, lines: [[15, 25], [1, 30]] },
  { n: 23, type: 'pdf', c: 4, lines: [[24, 16], [12, 40]] },
  { n: 24, type: 'pdf', c: 1, lines: [[18, 45], [17, 150], [29, 1]] },
  { n: 25, type: 'pdf', c: 5, lines: [[28, 12], [26, 24]] },
  { n: 26, type: 'pdf', c: 2, lines: [[22, 800], [23, 6]] },
  { n: 27, type: 'pdf', c: 6, lines: [[15, 30], [16, 45], [0, 12]] },
  { n: 28, type: 'pdf', c: 3, lines: [[18, 30], [3, 60]] },
  { n: 29, type: 'pdf', c: 7, lines: [[25, 24]] },
  { n: 30, type: 'pdf', c: 4, lines: [[24, 16], [12, 40]], po: 23 },
];

const round2 = (n) => Math.round(n * 100) / 100;
const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const custItemCode = (c, item) => `${c.code.slice(-2)}-${item.code.replace('-', '')}`;
const poNo = (c, n) => `PO-${c.code.slice(1)}-${2600 + n}`;

const totals = (lines) => {
  const net = round2(lines.reduce((s, [i, q]) => s + round2(q * ITEMS[i].price), 0));
  const vat = round2(net * 0.07);
  return { net, vat, grand: round2(net + vat) };
};

/* ---------------------------- PDF (hand-built) ---------------------------- */
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

class Canvas {
  ops = [];
  text(x, y, s, { size = 10, bold = false, align = 'left', width = 0, color = [0.12, 0.16, 0.22] } = {}) {
    // ประมาณความกว้างตัวอักษร Helvetica ~0.5em เพื่อจัดชิดขวา/กึ่งกลาง
    const w = s.length * size * (bold ? 0.56 : 0.52);
    const dx = align === 'right' ? width - w : align === 'center' ? (width - w) / 2 : 0;
    this.ops.push(`${color.join(' ')} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf ${(x + dx).toFixed(2)} ${y.toFixed(2)} Td (${esc(s)}) Tj ET`);
  }
  rect(x, y, w, h, { fill, stroke } = {}) {
    if (fill) this.ops.push(`${fill.join(' ')} rg ${x} ${y} ${w} ${h} re f`);
    if (stroke) this.ops.push(`${stroke.join(' ')} RG 0.6 w ${x} ${y} ${w} ${h} re S`);
  }
  line(x1, y1, x2, y2, color = [0.85, 0.87, 0.9]) {
    this.ops.push(`${color.join(' ')} RG 0.6 w ${x1} ${y1} m ${x2} ${y2} l S`);
  }
  toString() {
    return this.ops.join('\n');
  }
}

const NAVY = [0.118, 0.227, 0.373];
const GRAY = [0.42, 0.45, 0.5];

const buildPdf = (pages) => {
  const objs = [];
  const add = (body) => objs.push(body) && objs.length;
  const catalog = add('');
  const pagesObj = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map((content) => {
    const stream = content.toString();
    const c = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (out += `${String(o).padStart(10, '0')} 00000 n \n`));
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (Sample Purchase Order) /Producer (PASS mock generator) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
};

const pdfFor = (doc) => {
  const c = CUSTOMERS[doc.c];
  const po = poNo(c, doc.po ?? doc.n); // po = ใช้เลข PO เดียวกับเอกสารอื่น (เคส DUPLICATE)
  const t = totals(doc.lines);

  const p1 = new Canvas();
  // หัวเอกสาร
  p1.rect(0, 772, 595, 70, { fill: NAVY });
  p1.text(40, 810, c.name.toUpperCase(), { size: 14, bold: true, color: [1, 1, 1] });
  p1.text(40, 792, `Tax ID ${c.tax}  |  SAMPLE ADDRESS, NOT A REAL COMPANY`, { size: 8, color: [0.85, 0.9, 0.97] });
  p1.text(380, 805, 'PURCHASE ORDER', { size: 16, bold: true, color: [1, 1, 1], align: 'right', width: 175 });
  p1.text(380, 788, 'SAMPLE DOCUMENT - FICTITIOUS DATA', { size: 7, color: [0.85, 0.9, 0.97], align: 'right', width: 175 });

  // ข้อมูล PO
  const info = [
    ['PO Number', po],
    ['Payment', 'Credit 30 days'],
    ['Delivery', 'Within 14 days'],
    ['Currency', 'THB'],
  ];
  info.forEach(([k, v], i) => {
    p1.text(360, 742 - i * 16, k, { size: 9, color: GRAY });
    p1.text(430, 742 - i * 16, v, { size: 9, bold: true });
  });
  p1.text(40, 742, 'VENDOR', { size: 8, bold: true, color: GRAY });
  p1.text(40, 728, 'PASS Demo Company', { size: 10, bold: true });
  p1.text(40, 714, 'Sales Department', { size: 9 });
  p1.text(40, 700, 'Ship to: Customer main warehouse (sample)', { size: 9 });

  // ตารางรายการสินค้า
  const cols = [
    { k: 'No.', x: 40, w: 26 },
    { k: 'Item Code', x: 66, w: 80 },
    { k: 'Description', x: 146, w: 190 },
    { k: 'Qty', x: 336, w: 50, align: 'right' },
    { k: 'Unit', x: 390, w: 36 },
    { k: 'Unit Price', x: 426, w: 60, align: 'right' },
    { k: 'Amount', x: 486, w: 69, align: 'right' },
  ];
  let y = 650;
  p1.rect(40, y - 6, 515, 22, { fill: [0.93, 0.95, 0.98] });
  cols.forEach((col) => p1.text(col.x + 4, y, col.k, { size: 8.5, bold: true, color: NAVY, align: col.align, width: col.w - 8 }));
  y -= 24;
  doc.lines.forEach(([i, q], li) => {
    const it = ITEMS[i];
    const vals = [String(li + 1), custItemCode(c, it), it.name, money(q).replace('.00', ''), it.uom, money(it.price), money(round2(q * it.price))];
    cols.forEach((col, ci) => p1.text(col.x + 4, y, vals[ci], { size: 9, align: col.align, width: col.w - 8 }));
    p1.line(40, y - 8, 555, y - 8);
    y -= 22;
  });

  // ยอดรวม
  y -= 10;
  [
    ['Sub Total', money(t.net)],
    ['VAT 7%', money(t.vat)],
    ['Grand Total', money(t.grand)],
  ].forEach(([k, v], i) => {
    const bold = i === 2;
    if (bold) p1.rect(360, y - 7, 195, 22, { fill: [0.93, 0.95, 0.98] });
    p1.text(366, y, k, { size: 9.5, bold, color: bold ? NAVY : GRAY });
    p1.text(450, y, v, { size: 9.5, bold, align: 'right', width: 99 });
    y -= 22;
  });

  p1.text(40, 60, 'This is a sample purchase order generated for system testing. All names, codes and amounts are fictitious.', { size: 7.5, color: GRAY });
  p1.text(40, 40, `${po}  |  Page 1 of 2`, { size: 8, color: GRAY });

  const p2 = new Canvas();
  p2.text(40, 790, 'TERMS AND CONDITIONS', { size: 13, bold: true, color: NAVY });
  [
    '1. Prices are exclusive of VAT 7% unless stated otherwise.',
    '2. Please deliver goods with a copy of this purchase order.',
    '3. Invoices must reference the PO number shown on page 1.',
    '4. Goods not matching the specification may be returned.',
    '5. This document is a SAMPLE for software testing only.',
  ].forEach((s, i) => p2.text(40, 760 - i * 18, s, { size: 10 }));
  p2.rect(40, 520, 230, 100, { stroke: [0.8, 0.82, 0.86] });
  p2.rect(325, 520, 230, 100, { stroke: [0.8, 0.82, 0.86] });
  p2.text(50, 530, 'Requested by (sample)', { size: 9, color: GRAY });
  p2.text(335, 530, 'Authorized signature (sample)', { size: 9, color: GRAY });
  p2.text(40, 40, `${po}  |  Page 2 of 2`, { size: 8, color: GRAY });

  return buildPdf([p1, p2]);
};

/* --------------------------------- SVG ---------------------------------- */
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const svgFor = (doc) => {
  const c = CUSTOMERS[doc.c];
  const po = poNo(c, doc.n);
  const t = totals(doc.lines);
  const rows = doc.lines
    .map(([i, q], li) => {
      const it = ITEMS[i];
      const y = 330 + li * 44;
      return `<g font-size="19">
  <text x="60" y="${y}">${li + 1}</text>
  <text x="100" y="${y}">${xml(custItemCode(c, it))}</text>
  <text x="250" y="${y}">${xml(it.th)}</text>
  <text x="690" y="${y}" text-anchor="end">${money(q).replace('.00', '')}</text>
  <text x="710" y="${y}">${it.uom}</text>
  <text x="900" y="${y}" text-anchor="end">${money(it.price)}</text>
  <text x="1060" y="${y}" text-anchor="end">${money(round2(q * it.price))}</text>
  <line x1="50" y1="${y + 16}" x2="1070" y2="${y + 16}" stroke="#d9dde3"/>
</g>`;
    })
    .join('\n');
  const ty = 360 + doc.lines.length * 44;
  const blur = doc.blurry ? ' filter="url(#blur)"' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="1450" viewBox="0 0 1120 1450" font-family="Tahoma, 'Noto Sans Thai', sans-serif" fill="#1f2937">
  <defs><filter id="blur"><feGaussianBlur stdDeviation="3.2"/></filter></defs>
  <rect width="1120" height="1450" fill="#fbfaf7"/>
  <g transform="rotate(-0.6 560 700)"${blur}>
    <text x="60" y="90" font-size="34" font-weight="700" fill="#1e3a5f">ใบสั่งซื้อ / PURCHASE ORDER</text>
    <text x="60" y="130" font-size="20">${xml(c.name)} (ข้อมูลสมมติ)</text>
    <text x="60" y="160" font-size="16" fill="#6b7280">เลขประจำตัวผู้เสียภาษี ${c.tax}</text>
    <text x="1060" y="90" font-size="20" text-anchor="end">เลขที่ ${po}</text>
    <text x="1060" y="122" font-size="16" text-anchor="end" fill="#6b7280">เครดิต 30 วัน · ส่งภายใน 14 วัน</text>
    <text x="60" y="230" font-size="18">ผู้ขาย: PASS Demo Company</text>
    <rect x="50" y="265" width="1020" height="40" fill="#e8eef6"/>
    <g font-size="17" font-weight="700" fill="#1e3a5f">
      <text x="60" y="292">#</text><text x="100" y="292">รหัสสินค้า</text><text x="250" y="292">รายการ</text>
      <text x="690" y="292" text-anchor="end">จำนวน</text><text x="710" y="292">หน่วย</text>
      <text x="900" y="292" text-anchor="end">ราคา/หน่วย</text><text x="1060" y="292" text-anchor="end">จำนวนเงิน</text>
    </g>
${rows}
    <g font-size="20">
      <text x="760" y="${ty + 20}">รวมเป็นเงิน</text><text x="1060" y="${ty + 20}" text-anchor="end">${money(t.net)}</text>
      <text x="760" y="${ty + 56}">ภาษีมูลค่าเพิ่ม 7%</text><text x="1060" y="${ty + 56}" text-anchor="end">${money(t.vat)}</text>
      <text x="760" y="${ty + 96}" font-weight="700">ยอดรวมทั้งสิ้น</text><text x="1060" y="${ty + 96}" text-anchor="end" font-weight="700">${money(t.grand)}</text>
    </g>
    <text x="60" y="1380" font-size="15" fill="#6b7280">เอกสารตัวอย่างสำหรับทดสอบระบบ — ชื่อ รหัส และยอดเงินทั้งหมดเป็นข้อมูลสมมติ</text>
  </g>
</svg>
`;
};

DOCS.forEach((d) => {
  const id = `DOC-2026-${String(d.n).padStart(4, '0')}`;
  const file = join(OUT, `${id}.${d.type}`);
  writeFileSync(file, d.type === 'pdf' ? pdfFor(d) : svgFor(d));
  console.log('created', file);
});
