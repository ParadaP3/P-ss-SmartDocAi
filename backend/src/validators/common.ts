import { z } from 'zod';

/** ข้อความ/รหัสที่ผู้ใช้กรอก: ตัดช่องว่างหัวท้าย ห้ามว่าง และจำกัดความยาวตามคอลัมน์ */
export const text = (label: string, max: number) =>
  z
    .string({ error: `กรุณาระบุ ${label}` })
    .trim()
    .min(1, `กรุณาระบุ ${label}`)
    .max(max, `${label} ต้องไม่เกิน ${max} ตัวอักษร`);

/** รหัสอ้างอิงใน path เช่น USR-01 */
export const refId = (prefix: string) => z.string().regex(new RegExp(`^${prefix}-\\d{1,10}$`), 'รหัสไม่ถูกต้อง');
