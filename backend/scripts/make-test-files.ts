/**
 * npm run testfiles  สร้างชุดไฟล์ทดสอบสำหรับอัปโหลดบนเว็บ (ข้อมูลสมมติทั้งหมด)
 *
 * ผลลัพธ์อยู่ที่ C:\Web\pass-test-files\<YYYY-MM-DD_HHmmss>\ (นอก repo ห้าม commit)
 * เปลี่ยนที่เก็บได้ด้วย TEST_FILES_DIR และเลือก browser ด้วย BROWSER_PATH
 *
 * ใช้ของที่มีในเครื่องเท่านั้น (Windows):
 * - Microsoft Edge / Google Chrome แบบ headless: HTML → PNG (รูป 03, 04, 05)
 * - System.Drawing ผ่าน PowerShell: PNG → JPG
 * - PDF ทุกไฟล์เขียนเอง (scripts/lib/simplePdf.ts ฝังฟอนต์ Tahoma) เพราะ PDF จาก browser ดึงวรรณยุกต์ไทยบางตัวไม่ได้
 *
 * รันใหม่ทุกครั้งได้เลข PO ใหม่ (มีวันเวลาและเลขสุ่ม) และ SHA256 ใหม่ทุกไฟล์
 * ยกเว้น 09-ไฟล์ซ้ำ.pdf ที่ตั้งใจให้เป็นสำเนา 01 ทุก byte
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { extractFromText } from '../src/integrations/ai/mockAiProvider.js';
import { meaningfulLength, readPdfText } from '../src/integrations/pdf/pdfText.js';
import { SimplePdf, TtfFont, writePdf, type PdfPage, type Rgb } from './lib/simplePdf.js';

const OUT_ROOT = process.env.TEST_FILES_DIR ?? 'C:\\Web\\pass-test-files';
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const PDF_MIN_TEXT_CHARS = 50;

// ---------- ข้อมูลสมมติ ----------

const BUYER = {
  name: 'บริษัท ทดสอบระบบสมมติ จำกัด (TEST ONLY)',
  address: '99/9 ถนนทดสอบ แขวงตัวอย่าง เขตสมมติ กรุงเทพมหานคร 10999',
  // 13 หลักเลข 9 ทั้งหมด (check digit ถูกต้อง) ไม่ใช่เลขของบุคคลหรือนิติบุคคลจริง
  taxId: '9999999999994',
  shipTo: 'คลังสินค้าทดสอบ 1 เลขที่ 1 หมู่ 1 ตำบลสมมติ อำเภอทดสอบ จังหวัดตัวอย่าง 99999',
};
const SELLER = { name: 'บริษัท ผู้ขายตัวอย่าง จำกัด (DEMO SELLER)', address: '1 ถนนเดโม แขวงทดลอง เขตตัวอย่าง กรุงเทพมหานคร 10998' };

/** สินค้าทั่วไป ไม่มียี่ห้อ หน่วยเป็นอักษรอังกฤษตามที่ Mock AI อ่านได้ */
const CATALOG: readonly [string, string, number][] = [
  ['กระดาษถ่ายเอกสาร A4 80 แกรม', 'REAM', 125],
  ['ปากกาลูกลื่น สีน้ำเงิน 0.5 มม.', 'BOX', 96],
  ['แฟ้มเอกสารสันกว้าง 3 นิ้ว', 'PCS', 79],
  ['เทปกาวใส 1 นิ้ว', 'PACK', 45],
  ['ถุงมือผ้าฝ้าย ขนาดมาตรฐาน', 'PAIR', 18],
  ['น้ำยาทำความสะอาดพื้น 3.8 ลิตร', 'GAL', 189],
  ['สายไฟ VCT 2x1.5 ตร.มม.', 'ROLL', 1450],
  ['หลอดไฟ LED 18 วัตต์', 'PCS', 65],
  ['กล่องกระดาษลูกฟูก ขนาด ก', 'PCS', 12],
  ['พาเลทพลาสติก 110x110 ซม.', 'PCS', 890],
  ['ชุดไขควง 6 ชิ้น', 'SET', 259],
  ['เก้าอี้สำนักงาน ขาเหล็ก', 'PCS', 1590],
  ['ตลับหมึกเลเซอร์ สีดำ (ทั่วไป)', 'PCS', 1290],
  ['ฟิล์มยืดพันพาเลท 50 ซม.', 'ROLL', 320],
  ['หน้ากากอนามัย 3 ชั้น', 'BOX', 85],
  ['น้ำดื่มขวด 600 มล.', 'PACK', 52],
  ['สกรูเกลียวปล่อย 1 นิ้ว', 'BOX', 75],
  ['แบตเตอรี่ AA อัลคาไลน์', 'PACK', 110],
  ['ป้ายสติกเกอร์บาร์โค้ด 100x50', 'ROLL', 240],
  ['รองเท้าเซฟตี้ หัวเหล็ก', 'PAIR', 690],
];

interface Line { no: number; code: string; description: string; qty: number; uom: string; unitSatang: number; amountSatang: number }
interface Po {
  key: string;
  poNo: string;
  docDate: string;
  deliveryDate: string;
  lines: Line[];
  subtotal: number;
  vat: number;
  grandTotal: number;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const runId = `${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const runRand = randomBytes(2).toString('hex').toUpperCase();
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const money = (satang: number) =>
  (satang / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function makePo(key: string, lineCount: number): Po {
  const lines: Line[] = [];
  const start = randomInt(CATALOG.length);
  for (let i = 0; i < lineCount; i++) {
    const [description, uom, base] = CATALOG[(start + i) % CATALOG.length]!;
    // ราคาแกว่ง ±15% และจำนวนสุ่ม ทำให้ยอดรวมเปลี่ยนทุกรอบ
    const unitSatang = Math.round(base * 100 * (0.85 + Math.random() * 0.3));
    const qty = randomInt(1, 51);
    const round = lineCount > CATALOG.length ? ` ชุดที่ ${Math.floor(i / CATALOG.length) + 1}` : '';
    lines.push({ no: i + 1, code: `TST-${pad(((start + i) % CATALOG.length) + 1, 4)}`, description: description + round, qty, uom, unitSatang, amountSatang: unitSatang * qty });
  }
  const subtotal = lines.reduce((s, l) => s + l.amountSatang, 0);
  const vat = Math.round((subtotal * 7) / 100);
  const delivery = new Date(now.getTime() + 7 * 86400_000);
  return { key, poNo: `PO-T${runId}-${runRand}-${key}`, docDate: isoDate(now), deliveryDate: isoDate(delivery), lines, subtotal, vat, grandTotal: subtotal + vat };
}

// ---------- HTML ----------

const CSS = `
@page { size: A4; margin: 12mm 12mm 14mm 12mm; }
* { box-sizing: border-box; }
body { font-family: "Leelawadee UI", "Leelawadee", Tahoma, sans-serif; font-size: 10.5pt; color: #111; margin: 0; }
.page { page-break-after: always; break-after: page; position: relative; }
.page:last-child { page-break-after: auto; break-after: auto; }
h1 { font-size: 17pt; margin: 0 0 2mm; text-align: right; letter-spacing: .5px; }
.top { display: flex; justify-content: space-between; gap: 8mm; border-bottom: 2px solid #1f3a68; padding-bottom: 3mm; margin-bottom: 3mm; }
.buyer b { font-size: 13pt; color: #1f3a68; }
.meta { min-width: 72mm; }
.meta div, .info div { margin: .4mm 0; }
.info { display: grid; grid-template-columns: 1fr 1fr; gap: 1mm 8mm; margin-bottom: 3mm; }
table.items { width: 100%; border-collapse: collapse; }
table.items th { background: #1f3a68; color: #fff; font-weight: 600; padding: 1.6mm 1.5mm; }
table.items td { border-bottom: 1px solid #ccd; padding: 1.4mm 1.5mm; }
.r { text-align: right; } .c { text-align: center; }
table.sum { margin-left: auto; margin-top: 3mm; border-collapse: collapse; min-width: 80mm; }
table.sum td { padding: 1.2mm 2mm; } table.sum tr.g td { border-top: 2px solid #1f3a68; font-weight: 700; font-size: 12pt; }
.sign { display: flex; justify-content: space-between; margin-top: 14mm; }
.sign div { width: 70mm; border-top: 1px dotted #555; text-align: center; padding-top: 1mm; }
.note { margin-top: 6mm; font-size: 8.5pt; color: #666; border-top: 1px solid #ddd; padding-top: 2mm; }
.pageno { font-size: 8.5pt; color: #666; text-align: right; margin-top: 2mm; }
`;

/** ข้อความหัว/ท้ายเลือกคำให้ตรงกับ regex ของ Mock AI (PO No., Tax ID, Currency, Payment Terms, Ship to, Sub Total, VAT 7%, Grand Total) */
function poHtml(po: Po, opts: { perPage?: number; extraCss?: string; label?: string } = {}): string {
  const perPage = opts.perPage ?? po.lines.length;
  const chunks: Line[][] = [];
  for (let i = 0; i < po.lines.length; i += perPage) chunks.push(po.lines.slice(i, i + perPage));
  const total = chunks.length;
  const pages = chunks.map((chunk, idx) => {
    const last = idx === total - 1;
    const rows = chunk
      .map((l) => `<tr><td class="c">${l.no}</td><td>${l.code}</td><td>${esc(l.description)}</td><td class="r">${l.qty}</td><td class="c">${l.uom}</td><td class="r">${money(l.unitSatang)}</td><td class="r">${money(l.amountSatang)}</td></tr>`)
      .join('\n');
    const sum = last
      ? `<table class="sum">
  <tr><td>รวมเงิน / Sub Total</td><td class="r">${money(po.subtotal)}</td></tr>
  <tr><td>ภาษีมูลค่าเพิ่ม / VAT 7%</td><td class="r">${money(po.vat)}</td></tr>
  <tr class="g"><td>รวมทั้งสิ้น / Grand Total</td><td class="r">${money(po.grandTotal)}</td></tr>
</table>
<div class="sign"><div>ผู้สั่งซื้อ (ทดสอบ)</div><div>ผู้อนุมัติ (ทดสอบ)</div></div>`
      : '';
    return `<section class="page">
<div class="top">
  <div class="buyer"><b>${esc(BUYER.name)}</b><br>${esc(BUYER.address)}<br>Tax ID: ${BUYER.taxId}</div>
  <div class="meta"><h1>ใบสั่งซื้อ / PURCHASE ORDER</h1>
    <div>PO No.: <b>${po.poNo}</b></div>
    <div>วันที่ / Date: ${po.docDate}</div>
    <div>กำหนดส่ง / Delivery: ${po.deliveryDate}</div>
  </div>
</div>
<div class="info">
  <div>ผู้ขาย / Vendor: ${esc(SELLER.name)}<br>${esc(SELLER.address)}</div>
  <div>Ship to: ${esc(BUYER.shipTo)}</div>
  <div>Currency: THB</div>
  <div>Payment Terms: เครดิต 30 วัน</div>
</div>
<table class="items">
  <tr><th>ลำดับ</th><th>รหัสสินค้า</th><th>รายการ</th><th class="r">จำนวน</th><th>หน่วย</th><th class="r">ราคา/หน่วย</th><th class="r">จำนวนเงิน</th></tr>
${rows}
</table>
${sum}
<div class="note">เอกสารทดสอบระบบ ข้อมูลสมมติทั้งหมด ไม่ใช่คำสั่งซื้อจริง · ชุดทดสอบ ${runId}-${runRand}${opts.label ? ` · ${esc(opts.label)}` : ''}</div>
<div class="pageno">หน้า ${idx + 1} / ${total}</div>
</section>`;
  });
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${po.poNo}</title><style>${CSS}${opts.extraCss ?? ''}</style></head><body>${pages.join('\n')}</body></html>`;
}

// ---------- browser ----------

function findBrowser(): string {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter((p): p is string => !!p);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('ไม่พบ Microsoft Edge หรือ Google Chrome ตั้งค่า BROWSER_PATH ให้ชี้ไปที่ไฟล์ .exe');
  return found;
}

const browser = findBrowser();
const work = mkdtempSync(path.join(os.tmpdir(), 'pass-testfiles-'));
let htmlSeq = 0;

function runBrowser(args: string[], html: string, output: string): void {
  const htmlPath = path.join(work, `page-${++htmlSeq}.html`);
  writeFileSync(htmlPath, html, 'utf8');
  // profile แยกต่างหาก ไม่ไปเกาะกับ browser ที่ผู้ใช้เปิดอยู่
  const profile = path.join(work, `profile-${htmlSeq}`);
  execFileSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${profile}`, ...args, pathToFileURL(htmlPath).href], { stdio: 'ignore', timeout: 120_000 });
  if (!existsSync(output) || statSync(output).size === 0) throw new Error(`browser สร้างไฟล์ไม่สำเร็จ: ${output}`);
}

// A4 ที่ 150 dpi
const screenshot = (html: string, output: string) => runBrowser(['--hide-scrollbars', '--window-size=1240,1754', `--screenshot=${output}`], html, output);

function pngToJpg(png: string, jpg: string, quality = 85): void {
  const ps = `Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($env:SRC_PNG)
$bmp = New-Object System.Drawing.Bitmap $img.Width, $img.Height
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.Clear([System.Drawing.Color]::White); $g.DrawImage($img, 0, 0, $img.Width, $img.Height); $g.Dispose()
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]${quality})
$bmp.Save($env:DST_JPG, $codec, $ep); $bmp.Dispose(); $img.Dispose()`;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'pipe', timeout: 60_000, env: { ...process.env, SRC_PNG: png, DST_JPG: jpg } });
  if (!existsSync(jpg)) throw new Error(`แปลง JPG ไม่สำเร็จ: ${jpg}`);
}

// ---------- PDF เขียนเอง ----------

const PRODUCER = 'PASS test file generator';
const pdfDate = `20${runId}`;
const FONT_DIR = path.join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
const NAVY: Rgb = [0.12, 0.23, 0.41];
const GREY: Rgb = [0.4, 0.4, 0.4];
const WHITE: Rgb = [1, 1, 1];
const L = 36, R = 559, COL2 = 360;

/**
 * PDF ใบสั่งซื้อ ข้อความจริง (DIGITAL) ฝังฟอนต์ Tahoma
 * หัวและท้ายเลือกคำให้ตรงกับ regex ของ Mock AI (PO No., Tax ID, Currency, Payment Terms, Ship to, Sub Total, VAT 7%, Grand Total)
 * ชื่อลูกค้าอยู่บรรทัดของตัวเองบรรทัดแรกที่มีคำว่า "บริษัท"
 */
function poPdf(po: Po, opts: { perPage?: number; label?: string } = {}): Buffer {
  const fonts = [new TtfFont('Tahoma', path.join(FONT_DIR, 'tahoma.ttf')), new TtfFont('Tahoma-Bold', path.join(FONT_DIR, 'tahomabd.ttf'))];
  const doc = new SimplePdf(fonts, { title: `${po.poNo} (ข้อมูลทดสอบ)`, producer: PRODUCER, creationDate: pdfDate });
  const perPage = opts.perPage ?? po.lines.length;
  const total = Math.ceil(po.lines.length / perPage);
  const fit = (p: PdfPage, s: string, max: number, size: number) => { while (size > 6 && p.width(s, 0, size) > max) size -= 0.5; return size; };

  for (let pi = 0; pi < total; pi++) {
    const p = doc.addPage();
    p.text(R, 806, 'ใบสั่งซื้อ / PURCHASE ORDER', { font: 1, size: 16, color: NAVY, align: 'right' });
    p.text(L, 782, BUYER.name, { font: 1, size: 13, color: NAVY });
    p.text(L, 766, BUYER.address, { size: fit(p, BUYER.address, COL2 - L - 10, 9) });
    p.text(L, 753, `Tax ID: ${BUYER.taxId}`, { size: 9 });
    p.text(COL2, 766, `PO No.: ${po.poNo}`, { font: 1, size: 9.5 });
    p.text(COL2, 753, `วันที่ / Date: ${po.docDate}`, { size: 9 });
    p.text(COL2, 740, `กำหนดส่ง / Delivery: ${po.deliveryDate}`, { size: 9 });
    p.line(L, 731, R, 731, NAVY, 1.5);

    p.text(L, 715, `ผู้ขาย / Vendor: ${SELLER.name}`, { size: 9 });
    p.text(L, 702, SELLER.address, { size: fit(p, SELLER.address, COL2 - L - 10, 9) });
    p.text(COL2, 715, 'Currency: THB', { size: 9 });
    p.text(COL2, 702, 'Payment Terms: เครดิต 30 วัน', { size: 9 });
    const ship = `Ship to: ${BUYER.shipTo}`;
    p.text(L, 689, ship, { size: fit(p, ship, R - L, 9) });

    // ตาราง: ลำดับ | รหัส | รายการ | จำนวน | หน่วย | ราคา/หน่วย | จำนวนเงิน
    const cols = { no: 52, code: 68, desc: 128, qty: 392, uom: 418, unit: 490, amt: 553 };
    p.rect(L, 660, R - L, 18, NAVY);
    const th = { font: 1, size: 8.5, color: WHITE };
    p.text(cols.no, 666, 'ลำดับ', { ...th, align: 'center' });
    p.text(cols.code, 666, 'รหัสสินค้า', th);
    p.text(cols.desc, 666, 'รายการ', th);
    p.text(cols.qty, 666, 'จำนวน', { ...th, align: 'right' });
    p.text(cols.uom, 666, 'หน่วย', { ...th, align: 'center' });
    p.text(cols.unit, 666, 'ราคา/หน่วย', { ...th, align: 'right' });
    p.text(cols.amt, 666, 'จำนวนเงิน', { ...th, align: 'right' });

    let y = 646;
    for (const l of po.lines.slice(pi * perPage, (pi + 1) * perPage)) {
      p.text(cols.no, y, String(l.no), { size: 9, align: 'center' });
      p.text(cols.code, y, l.code, { size: 9 });
      p.text(cols.desc, y, l.description, { size: fit(p, l.description, cols.qty - cols.desc - 40, 9) });
      p.text(cols.qty, y, String(l.qty), { size: 9, align: 'right' });
      p.text(cols.uom, y, l.uom, { size: 9, align: 'center' });
      p.text(cols.unit, y, money(l.unitSatang), { size: 9, align: 'right' });
      p.text(cols.amt, y, money(l.amountSatang), { size: 9, align: 'right' });
      p.line(L, y - 6, R, y - 6);
      y -= 18;
    }

    if (pi === total - 1) {
      y -= 8;
      const sumRow = (label: string, value: string, bold = false) => {
        p.text(COL2, y, label, { font: bold ? 1 : 0, size: bold ? 10.5 : 9.5 });
        p.text(cols.amt, y, value, { font: bold ? 1 : 0, size: bold ? 10.5 : 9.5, align: 'right' });
        y -= 16;
      };
      sumRow('รวมเงิน / Sub Total', money(po.subtotal));
      sumRow('ภาษีมูลค่าเพิ่ม / VAT 7%', money(po.vat));
      p.line(COL2, y + 11, R, y + 11, NAVY, 1.2);
      sumRow('รวมทั้งสิ้น / Grand Total', money(po.grandTotal), true);
      y -= 46;
      p.line(60, y, 230, y, GREY, 0.6, 2);
      p.line(365, y, 535, y, GREY, 0.6, 2);
      p.text(145, y - 13, 'ผู้สั่งซื้อ (ทดสอบ)', { size: 9, align: 'center' });
      p.text(450, y - 13, 'ผู้อนุมัติ (ทดสอบ)', { size: 9, align: 'center' });
    }

    p.line(L, 52, R, 52, [0.85, 0.85, 0.85]);
    p.text(L, 40, `เอกสารทดสอบระบบ ข้อมูลสมมติทั้งหมด ไม่ใช่คำสั่งซื้อจริง · ชุดทดสอบ ${runId}-${runRand}${opts.label ? ` · ${opts.label}` : ''}`, { size: 7.5, color: GREY });
    p.text(R, 40, `หน้า ${pi + 1} / ${total}`, { size: 7.5, color: GREY, align: 'right' });
  }
  return doc.toBuffer();
}

const stream = (dict: string, data: Buffer) =>
  Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);
const info = (title: string) => Buffer.from(`<< /Title (${title}) /Producer (${PRODUCER}) /CreationDate (D:${pdfDate}) >>`, 'latin1');

/** ขนาดและจำนวนสีจาก SOF marker ของ JPEG */
function jpegInfo(buf: Buffer): { width: number; height: number; components: number } {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error('JPEG ไม่ถูกต้อง');
    const marker = buf[i + 1]!;
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), components: buf[i + 9]! };
    }
    i += 2 + len;
  }
  throw new Error('ไม่พบ SOF ใน JPEG');
}

/** PDF 1 หน้า A4 มีแต่ภาพ JPEG ไม่มี text layer (เหมือนเครื่องสแกน) */
function imagePdf(jpg: Buffer, title: string): Buffer {
  const { width, height, components } = jpegInfo(jpg);
  const cs = components === 1 ? '/DeviceGray' : components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
  return writePdf([
    Buffer.from('<< /Type /Catalog /Pages 3 0 R >>', 'latin1'),
    info(title),
    Buffer.from('<< /Type /Pages /Kids [4 0 R] /Count 1 >>', 'latin1'),
    Buffer.from('<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 6 0 R >>', 'latin1'),
    stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode`, jpg),
    stream('', Buffer.from('q 595 0 0 842 0 0 cm /Im0 Do Q', 'latin1')),
  ]);
}

/** PDF ถูกรูปแบบ แต่ใหญ่เกินเพดาน (ข้อมูลสุ่มใน stream ที่ไม่ได้ใช้) */
function oversizePdf(bytes: number, title: string): Buffer {
  const text = `BT /F1 18 Tf 60 760 Td (PASS TEST FILE - OVERSIZE ${runId}-${runRand}) Tj ET`;
  return writePdf([
    Buffer.from('<< /Type /Catalog /Pages 3 0 R >>', 'latin1'),
    info(title),
    Buffer.from('<< /Type /Pages /Kids [4 0 R] /Count 1 >>', 'latin1'),
    Buffer.from('<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents 5 0 R >>', 'latin1'),
    stream('', Buffer.from(text, 'latin1')),
    stream('/Type /EmbeddedFile', randomBytes(bytes)),
  ]);
}

// ---------- สร้างไฟล์ ----------

interface Entry { file: string; expect: string; po?: Po; note: string }

async function main(): Promise<void> {
  const outDir = path.join(OUT_ROOT, stamp);
  if (existsSync(outDir)) throw new Error(`มีโฟลเดอร์นี้อยู่แล้ว: ${outDir}`);
  mkdirSync(outDir, { recursive: true });
  const out = (name: string) => path.join(outDir, name);
  console.log(`browser: ${browser}`);
  console.log(`สร้างไฟล์ที่ ${outDir}`);

  const po01 = makePo('01', 8);
  const po02 = makePo('02', 36);
  const po03 = makePo('03', 6);
  const po04 = makePo('04', 7);
  const po05 = makePo('05', 5);
  const po06 = makePo('06', 3);
  const po07 = makePo('07', 3);
  const po08 = makePo('08', 3);

  const entries: Entry[] = [];
  const step = (name: string) => process.stdout.write(`  ${name} ... `);
  const done = () => console.log('ok');

  step('01'); writeFileSync(out('01-ใบสั่งซื้อ-ปกติ.pdf'), poPdf(po01)); done();
  entries.push({ file: '01-ใบสั่งซื้อ-ปกติ.pdf', expect: 'NEED_MAPPING', po: po01, note: 'PDF ปกติ 1 หน้า (DIGITAL)' });

  step('02'); writeFileSync(out('02-po-หลายหน้า.pdf'), poPdf(po02, { perPage: 12 })); done();
  entries.push({ file: '02-po-หลายหน้า.pdf', expect: 'NEED_MAPPING', po: po02, note: `PDF ปกติ 3 หน้า ${po02.lines.length} รายการ (DIGITAL)` });

  // ภาพสแกน: ขาวดำ เอียงเล็กน้อย แล้วฝังเป็นรูปใน PDF
  step('03');
  const scanCss = 'html{background:#f4f2ec} body{filter:grayscale(1) contrast(1.15) blur(.3px); transform:rotate(.6deg); transform-origin:50% 0; padding:18px 30px}';
  const scanPng = path.join(work, 'scan.png');
  const scanJpg = path.join(work, 'scan.jpg');
  screenshot(poHtml(po03, { extraCss: scanCss, label: 'ภาพสแกน' }), scanPng);
  pngToJpg(scanPng, scanJpg, 70);
  writeFileSync(out('03-scanned.pdf'), imagePdf(readFileSync(scanJpg), `PASS test scanned ${runId}`));
  done();
  entries.push({ file: '03-scanned.pdf', expect: 'NEED_MAPPING', po: po03, note: 'PDF รูปภาพ ไม่มีข้อความ (SCANNED) Mock ใส่ค่า MOCK แทน' });

  const imgCss = 'body{padding:24px 34px}';
  step('04'); screenshot(poHtml(po04, { extraCss: imgCss, label: 'รูป PNG' }), out('04-po.png')); done();
  entries.push({ file: '04-po.png', expect: 'NEED_MAPPING', po: po04, note: 'รูป PNG (IMAGE) Mock ใส่ค่า MOCK แทน' });

  step('05');
  const png05 = path.join(work, '05.png');
  screenshot(poHtml(po05, { extraCss: imgCss, label: 'รูป JPG' }), png05);
  pngToJpg(png05, out('05-po.jpg'));
  done();
  entries.push({ file: '05-po.jpg', expect: 'NEED_MAPPING', po: po05, note: 'รูป JPG (IMAGE) Mock ใส่ค่า MOCK แทน' });

  step('06'); writeFileSync(out('06-mock-invalid.pdf'), poPdf(po06, { label: 'mock-invalid' })); done();
  entries.push({ file: '06-mock-invalid.pdf', expect: 'NEED_REVIEW', po: po06, note: 'ชื่อไฟล์มี mock-invalid: ผล AI ไม่ผ่าน schema' });

  step('07'); writeFileSync(out('07-mock-error.pdf'), poPdf(po07, { label: 'mock-error' })); done();
  entries.push({ file: '07-mock-error.pdf', expect: 'RETRY_WAIT', po: po07, note: 'ชื่อไฟล์มี mock-error: error ชั่วคราว ลองซ้ำจนครบจำนวนแล้วจบที่ ERROR' });

  step('08'); writeFileSync(out('08-mock-fatal.pdf'), poPdf(po08, { label: 'mock-fatal' })); done();
  entries.push({ file: '08-mock-fatal.pdf', expect: 'ERROR', po: po08, note: 'ชื่อไฟล์มี mock-fatal: error ถาวร' });

  step('09'); copyFileSync(out('01-ใบสั่งซื้อ-ปกติ.pdf'), out('09-ไฟล์ซ้ำ.pdf')); done();
  entries.push({ file: '09-ไฟล์ซ้ำ.pdf', expect: 'ถูกปฏิเสธ 409 DUPLICATE_FILE', note: 'สำเนา 01 ทุก byte (อัปโหลด 01 ก่อน)' });

  step('10');
  writeFileSync(out('10-ไฟล์ปลอม.pdf'), `ไฟล์นี้เป็นข้อความธรรมดา ไม่ใช่ PDF\nเปลี่ยนนามสกุลเป็น .pdf เพื่อทดสอบการตรวจ file signature\nชุดทดสอบ ${runId}-${runRand} ${randomBytes(8).toString('hex')}\n`, 'utf8');
  done();
  entries.push({ file: '10-ไฟล์ปลอม.pdf', expect: 'ถูกปฏิเสธ 415 FILE_SIGNATURE_INVALID', note: 'ไฟล์ข้อความเปลี่ยนนามสกุล' });

  step('11'); writeFileSync(out('11-เกิน-20MB.pdf'), oversizePdf(MAX_UPLOAD_BYTES + 1024 * 1024, `PASS test oversize ${runId}`)); done();
  entries.push({ file: '11-เกิน-20MB.pdf', expect: 'ถูกปฏิเสธ 413 FILE_TOO_LARGE', note: 'PDF ถูกรูปแบบ แต่ใหญ่กว่า 20 MB' });

  // ---------- ตรวจผล ----------
  console.log('\nตรวจไฟล์');
  const problems: string[] = [];
  const hashes = new Map<string, string>();
  const rows = entries.map((e) => {
    const buf = readFileSync(out(e.file));
    const sha = createHash('sha256').update(buf).digest('hex');
    const dup = hashes.get(sha);
    if (dup && !(e.file.startsWith('09') && dup.startsWith('01'))) problems.push(`${e.file} SHA256 ซ้ำกับ ${dup}`);
    if (!dup) hashes.set(sha, e.file);
    return { ...e, size: buf.length, sha256: sha };
  });
  if (rows.find((r) => r.file.startsWith('09'))?.sha256 !== rows.find((r) => r.file.startsWith('01'))?.sha256) problems.push('09 ไม่ใช่สำเนา 01');
  if ((rows.find((r) => r.file.startsWith('11'))?.size ?? 0) <= MAX_UPLOAD_BYTES) problems.push('11 ไม่เกิน 20 MB');
  if (readFileSync(out('10-ไฟล์ปลอม.pdf')).subarray(0, 5).toString('latin1') === '%PDF-') problems.push('10 ขึ้นต้นด้วย %PDF-');

  // อ่าน PDF ด้วย pdf-parse และ regex ของ Mock AI ชุดเดียวกับ worker
  for (const [file, po, pages] of [['01-ใบสั่งซื้อ-ปกติ.pdf', po01, 1], ['02-po-หลายหน้า.pdf', po02, 3]] as const) {
    const r = await readPdfText(readFileSync(out(file)));
    const x = extractFromText(r.text);
    const check = (ok: boolean, what: string) => { if (!ok) problems.push(`${file}: ${what}`); };
    check(r.pages === pages, `จำนวนหน้า ${r.pages} ต้องเป็น ${pages}`);
    check(x.header.customerPo === po.poNo, `PO ที่อ่านได้ ${x.header.customerPo} ต้องเป็น ${po.poNo}`);
    check(x.header.customerTaxId === BUYER.taxId, `Tax ID ที่อ่านได้ ${x.header.customerTaxId}`);
    check(x.header.customerName === BUYER.name, `ชื่อลูกค้าที่อ่านได้ ${x.header.customerName}`);
    check(x.lines.length === po.lines.length, `อ่านรายการได้ ${x.lines.length} ต้องเป็น ${po.lines.length}`);
    check(x.lines.every((l, i) => l.description === po.lines[i]?.description), 'คำอธิบายสินค้า (ภาษาไทย) อ่านได้ไม่ตรง');
    check(x.summary.grandTotal === po.grandTotal / 100, `Grand Total ที่อ่านได้ ${x.summary.grandTotal}`);
    check(x.summary.subtotal === po.subtotal / 100 && x.summary.vatAmount === po.vat / 100, 'Sub Total / VAT อ่านได้ไม่ตรง');
    console.log(`  ${file}: ${r.pages} หน้า, PO ${x.header.customerPo}, ${x.lines.length} รายการ, Grand Total ${x.summary.grandTotal}`);
  }
  const scan = await readPdfText(readFileSync(out('03-scanned.pdf')));
  if (meaningfulLength(scan.text) >= PDF_MIN_TEXT_CHARS) problems.push('03-scanned.pdf ยังมีข้อความให้ดึง');
  console.log(`  03-scanned.pdf: ${scan.pages} หน้า, ข้อความที่ดึงได้ ${meaningfulLength(scan.text)} ตัวอักษร (ต่ำกว่า ${PDF_MIN_TEXT_CHARS} = SCANNED)`);

  // ---------- บันทึกสรุปในโฟลเดอร์ ----------
  const manifest = {
    runId: `${runId}-${runRand}`,
    createdAt: now.toISOString(),
    note: 'ข้อมูลสมมติทั้งหมด ไม่ใช่เอกสารจริง',
    buyer: { name: BUYER.name, taxId: BUYER.taxId },
    files: rows.map((r) => ({
      file: r.file, expect: r.expect, note: r.note, size: r.size, sha256: r.sha256,
      ...(r.po ? { poNo: r.po.poNo, lines: r.po.lines.length, subtotal: money(r.po.subtotal), vat: money(r.po.vat), grandTotal: money(r.po.grandTotal) } : {}),
    })),
  };
  writeFileSync(out('manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  const md = [
    `# ชุดไฟล์ทดสอบ ${manifest.runId}`, '', `สร้างเมื่อ ${now.toLocaleString('th-TH')} · ข้อมูลสมมติทั้งหมด`, '',
    'อัปโหลด 01 ก่อน 09 (09 ต้องถูกปฏิเสธว่าซ้ำ)', '',
    '| ไฟล์ | ผลที่ควรได้ | เลข PO | ยอดรวม | หมายเหตุ |', '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.file} | ${r.expect} | ${r.po?.poNo ?? '-'} | ${r.po ? money(r.po.grandTotal) : '-'} | ${r.note} |`), '',
  ].join('\n');
  writeFileSync(out('README.md'), md, 'utf8');

  console.log('');
  console.table(rows.map((r) => ({ file: r.file, expect: r.expect, poNo: r.po?.poNo ?? '-', grandTotal: r.po ? money(r.po.grandTotal) : '-', sha256: r.sha256.slice(0, 12) })));
  if (problems.length) {
    console.error(`\nพบปัญหา ${problems.length} ข้อ:\n- ${problems.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log(`\nเสร็จ ไม่มีปัญหา · ${outDir}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => rmSync(work, { recursive: true, force: true }));
