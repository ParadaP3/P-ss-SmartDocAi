/** ไฟล์ตัวอย่างขนาดเล็กที่ signature ถูกต้อง (ใช้ใน test เท่านั้น ไม่ใช่เอกสารจริง) */
export const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF\n');
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
/** หัวไฟล์ Windows executable */
export const EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');

/** PDF ที่ไม่ซ้ำกันในแต่ละครั้ง (SHA256 ต่างกัน) ขนาดประมาณ extraBytes */
export function uniquePdf(tag: string, extraBytes = 0): Buffer {
  return Buffer.concat([Buffer.from(`%PDF-1.7\n% ${tag} ${Date.now()} ${Math.random()}\n`), Buffer.alloc(extraBytes, 0x20), Buffer.from('\n%%EOF\n')]);
}
