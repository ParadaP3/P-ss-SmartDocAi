/**
 * ตัวเขียน PDF ขนาดเล็กสำหรับสคริปต์สร้างไฟล์ทดสอบ (ไม่ต้องติดตั้ง package เพิ่ม)
 *
 * ทำไมไม่ใช้ Edge/Chrome พิมพ์ PDF: browser เขียน glyph วรรณยุกต์ที่ซ้อนบนสระบน (เช่น "สั่ง" "ชิ้น")
 * โดยไม่มีค่าใน ToUnicode ข้อความที่ pdf-parse ดึงได้จึงหายเป็นช่องว่าง
 * ตัวนี้ฝังฟอนต์ TrueType (เช่น Tahoma ของ Windows) แบบ CIDFontType2 และเขียน ToUnicode เอง
 * ทุก glyph จึงดึงกลับเป็นอักขระเดิมได้ครบ
 *
 * การวางสระ/วรรณยุกต์ไทยใช้กฎพื้นฐาน (ฟอนต์ Thai บน Windows ให้ mark กว้าง 0 วางตำแหน่งต่ำ):
 * - วรรณยุกต์ที่ตามหลังสระบน หรืออยู่ก่อน "ำ" ยกสูงขึ้น
 * - สระบน/วรรณยุกต์บนพยัญชนะหางสูง (ป ฝ ฟ ฬ) ขยับซ้าย
 */
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const UPPER_VOWELS = new Set([0x0e31, 0x0e34, 0x0e35, 0x0e36, 0x0e37, 0x0e47, 0x0e4d]);
const TONES = new Set([0x0e48, 0x0e49, 0x0e4a, 0x0e4b, 0x0e4c]);
const LOWER_VOWELS = new Set([0x0e38, 0x0e39, 0x0e3a]);
const TALL = new Set([0x0e1b, 0x0e1d, 0x0e1f, 0x0e2c]);
const SARA_AM = 0x0e33;
/** หน่วย em */
const TONE_RAISE = 0.24;
const TALL_SHIFT = 0.11;

export class TtfFont {
  readonly data: Buffer;
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly bbox: [number, number, number, number];
  private readonly tables: Record<string, number> = {};
  private readonly numHMetrics: number;
  private readonly cmap = new Map<number, number>();
  /** glyph ที่ใช้ → อักขระ (ใช้เขียน ToUnicode และ W) */
  readonly used = new Map<number, number>();

  constructor(readonly name: string, file: string) {
    const b = (this.data = readFileSync(file));
    const n = b.readUInt16BE(4);
    for (let i = 0; i < n; i++) this.tables[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
    for (const t of ['head', 'hhea', 'hmtx', 'cmap', 'maxp']) if (this.tables[t] === undefined) throw new Error(`${file}: ไม่มีตาราง ${t}`);
    const head = this.tables.head!;
    this.unitsPerEm = b.readUInt16BE(head + 18);
    this.bbox = [b.readInt16BE(head + 36), b.readInt16BE(head + 38), b.readInt16BE(head + 40), b.readInt16BE(head + 42)];
    const hhea = this.tables.hhea!;
    this.ascent = b.readInt16BE(hhea + 4);
    this.descent = b.readInt16BE(hhea + 6);
    this.numHMetrics = b.readUInt16BE(hhea + 34);
    this.readCmap();
  }

  /** cmap format 4 ของ Windows Unicode BMP (3,1) */
  private readCmap(): void {
    const b = this.data;
    const c = this.tables.cmap!;
    let sub = -1;
    for (let i = 0; i < b.readUInt16BE(c + 2); i++) {
      if (b.readUInt16BE(c + 4 + i * 8) === 3 && b.readUInt16BE(c + 6 + i * 8) === 1) sub = c + b.readUInt32BE(c + 8 + i * 8);
    }
    if (sub < 0 || b.readUInt16BE(sub) !== 4) throw new Error(`${this.name}: ไม่มี cmap (3,1) format 4`);
    const seg = b.readUInt16BE(sub + 6) / 2;
    const ends = sub + 14, starts = ends + seg * 2 + 2, deltas = starts + seg * 2, ranges = deltas + seg * 2;
    for (let i = 0; i < seg; i++) {
      const end = b.readUInt16BE(ends + i * 2), start = b.readUInt16BE(starts + i * 2);
      const delta = b.readInt16BE(deltas + i * 2), ro = b.readUInt16BE(ranges + i * 2);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        let g = ro === 0 ? (cp + delta) & 0xffff : b.readUInt16BE(ranges + i * 2 + ro + (cp - start) * 2);
        if (ro !== 0 && g !== 0) g = (g + delta) & 0xffff;
        if (g) this.cmap.set(cp, g);
      }
    }
  }

  glyph(cp: number): number {
    const g = this.cmap.get(cp) ?? 0;
    if (g && !this.used.has(g)) this.used.set(g, cp);
    return g;
  }

  /** ความกว้าง glyph หน่วย 1/1000 em */
  advance(gid: number): number {
    const i = Math.min(gid, this.numHMetrics - 1);
    return (this.data.readUInt16BE(this.tables.hmtx! + i * 4) * 1000) / this.unitsPerEm;
  }
}

interface PlacedGlyph { gid: number; dx: number; dy: number }

/** แปลงข้อความเป็น glyph พร้อมตำแหน่งสระ/วรรณยุกต์ไทย (dx, dy หน่วย em) */
function layout(font: TtfFont, text: string): { glyphs: PlacedGlyph[]; width: number } {
  const cps = [...text.normalize('NFC')].map((c) => c.codePointAt(0)!);
  const glyphs: PlacedGlyph[] = [];
  let width = 0;
  let base = 0;
  cps.forEach((cp, i) => {
    const gid = font.glyph(cp);
    const isMark = UPPER_VOWELS.has(cp) || TONES.has(cp);
    let dx = 0, dy = 0;
    if (isMark) {
      if (TALL.has(base)) dx = -TALL_SHIFT;
      if (TONES.has(cp) && (UPPER_VOWELS.has(cps[i - 1] ?? 0) || cps[i + 1] === SARA_AM)) dy = TONE_RAISE;
    } else if (!LOWER_VOWELS.has(cp)) {
      base = cp;
    }
    glyphs.push({ gid, dx, dy });
    width += font.advance(gid);
  });
  return { glyphs, width };
}

const hex4 = (n: number) => n.toString(16).padStart(4, '0');
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

export type Rgb = [number, number, number];
export interface TextOpts { font?: number; size?: number; color?: Rgb; align?: 'left' | 'right' | 'center' }

export class PdfPage {
  readonly ops: string[] = [];
  constructor(private readonly doc: SimplePdf) {}

  text(x: number, y: number, str: string, o: TextOpts = {}): void {
    const fi = o.font ?? 0;
    const font = this.doc.fonts[fi]!;
    const size = o.size ?? 10;
    const { glyphs, width } = layout(font, str);
    const w = (width * size) / 1000;
    const x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    const [r, g, b] = o.color ?? [0.07, 0.07, 0.07];
    const out = [`BT /F${fi} ${size} Tf ${f2(r)} ${f2(g)} ${f2(b)} rg ${f2(x0)} ${f2(y)} Td`];
    let rise = 0;
    let run: string[] = [];
    const flush = () => { if (run.length) out.push(`[${run.join(' ')}] TJ`); run = []; };
    for (const gl of glyphs) {
      if (gl.dy !== rise) { flush(); rise = gl.dy; out.push(`${f2(rise * size)} Ts`); }
      // TJ: ค่าบวก = เลื่อนซ้าย (หน่วย 1/1000 em)
      if (gl.dx) run.push(String(Math.round(-gl.dx * 1000)));
      run.push(`<${hex4(gl.gid)}>`);
      if (gl.dx) run.push(String(Math.round(gl.dx * 1000)));
    }
    flush();
    if (rise) out.push('0 Ts');
    out.push('ET');
    this.ops.push(out.join(' '));
  }

  width(str: string, font = 0, size = 10): number {
    return (layout(this.doc.fonts[font]!, str).width * size) / 1000;
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb): void {
    this.ops.push(`${f2(fill[0])} ${f2(fill[1])} ${f2(fill[2])} rg ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb = [0.75, 0.75, 0.8], width = 0.5, dash?: number): void {
    this.ops.push(`${dash ? `[${dash}] 0 d ` : ''}${f2(color[0])} ${f2(color[1])} ${f2(color[2])} RG ${width} w ${f2(x1)} ${f2(y1)} m ${f2(x2)} ${f2(y2)} l S${dash ? ' [] 0 d' : ''}`);
  }
}

/** PDF A4 แนวตั้ง หน่วย point (595 x 842) จุด (0,0) อยู่มุมล่างซ้าย */
export class SimplePdf {
  readonly pages: PdfPage[] = [];
  readonly fonts: TtfFont[];
  constructor(fonts: TtfFont[], private readonly meta: { title: string; producer: string; creationDate: string }) {
    this.fonts = fonts;
  }

  addPage(): PdfPage {
    const p = new PdfPage(this);
    this.pages.push(p);
    return p;
  }

  toBuffer(): Buffer {
    const objs: Buffer[] = [];
    const add = (b: Buffer | string) => { objs.push(typeof b === 'string' ? Buffer.from(b, 'latin1') : b); return objs.length; };
    const stream = (dict: string, data: Buffer, compress = true) => {
      const body = compress ? deflateSync(data) : data;
      return Buffer.concat([Buffer.from(`<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${body.length} >>\nstream\n`, 'latin1'), body, Buffer.from('\nendstream', 'latin1')]);
    };
    const catalog = add('');
    const pdfString = (s: string) => `<FEFF${Buffer.from(s, 'utf16le').swap16().toString('hex').toUpperCase()}>`;
    add(`<< /Title ${pdfString(this.meta.title)} /Producer ${pdfString(this.meta.producer)} /CreationDate (D:${this.meta.creationDate}) >>`);
    const pagesId = add('');

    const fontIds = this.fonts.map((f) => {
      const scale = 1000 / f.unitsPerEm;
      const gids = [...f.used.keys()].sort((a, b) => a - b);
      const fontFile = add(stream(`/Length1 ${f.data.length}`, f.data));
      const descriptor = add(`<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.map((v) => Math.round(v * scale)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.ascent * scale)} /Descent ${Math.round(f.descent * scale)} /CapHeight ${Math.round(f.ascent * scale * 0.7)} /StemV 80 /FontFile2 ${fontFile} 0 R >>`);
      const widths = gids.map((g) => `${g} [${Math.round(f.advance(g))}]`).join(' ');
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /DW 1000 /W [${widths}] /CIDToGIDMap /Identity >>`);
      const chunks: string[] = [];
      for (let i = 0; i < gids.length; i += 100) {
        const part = gids.slice(i, i + 100);
        chunks.push(`${part.length} beginbfchar\n${part.map((g) => `<${hex4(g)}> <${hex4(f.used.get(g)!)}>`).join('\n')}\nendbfchar`);
      }
      const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chunks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
      const toUnicode = add(stream('', Buffer.from(cmap, 'latin1')));
      return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
    });
    const fontRes = fontIds.map((id, i) => `/F${i} ${id} 0 R`).join(' ');

    const pageIds = this.pages.map((p) => {
      const content = add(stream('', Buffer.from(p.ops.join('\n'), 'latin1')));
      return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << ${fontRes} >> >> /Contents ${content} 0 R >>`);
    });
    objs[catalog - 1] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`, 'latin1');
    objs[pagesId - 1] = Buffer.from(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`, 'latin1');
    return writePdf(objs, catalog, 2);
  }
}

/** ประกอบ PDF จาก object (เลข object = ลำดับ +1) พร้อม xref */
export function writePdf(objects: Buffer[], root = 1, info = 2): Buffer {
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let offset = parts[0]!.length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(offset);
    const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
    parts.push(obj);
    offset += obj.length;
  });
  const xref = ['xref', `0 ${objects.length + 1}`, '0000000000 65535 f ', ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n `)].join('\n');
  parts.push(Buffer.from(`${xref}\ntrailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}
