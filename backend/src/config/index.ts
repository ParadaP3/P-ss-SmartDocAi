import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { parseEnv, type Env } from './env.js';

export { EnvValidationError, parseEnv, type Env } from './env.js';

/** โฟลเดอร์ backend/ (มี package.json) ใช้ได้ทั้งตอนรันด้วย tsx จาก src และ node จาก dist */
export function backendRoot(): string {
  let dir = import.meta.dirname;
  while (!existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('หาโฟลเดอร์ backend/ ไม่พบ');
    dir = parent;
  }
  return dir;
}

let cached: Env | undefined;

/**
 * โหลด backend/.env (ถ้ามี) แล้วตรวจด้วย Zod ค่าที่ตั้งไว้ใน environment จริงมีผลเหนือไฟล์ .env
 * NODE_ENV=test จะไม่อ่านไฟล์ .env เพื่อไม่ให้ test ไปใช้ Database จริง
 */
export function loadEnv(): Env {
  if (cached) return cached;
  if (process.env.NODE_ENV !== 'test') {
    const file = path.join(backendRoot(), '.env');
    if (existsSync(file)) dotenv.config({ path: file, quiet: true });
  }
  cached = parseEnv(process.env);
  return cached;
}
