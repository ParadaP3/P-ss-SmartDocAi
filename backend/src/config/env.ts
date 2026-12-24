import { z } from 'zod';

/**
 * ค่าตั้งค่าทั้งหมดของ Backend อ่านจาก process.env (โหลดจาก backend/.env ด้วย dotenv ใน loadEnvFile)
 * ห้ามอ่าน process.env ตรงจากไฟล์อื่น ให้ import `env` จาก config/index.ts แทน
 */

const booleanString = z
  .enum(['true', 'false', '1', '0', 'yes', 'no'], {
    error: 'ต้องเป็น true หรือ false',
  })
  .transform((v) => v === 'true' || v === '1' || v === 'yes');

const port = z.coerce.number().int().min(1).max(65535);

const originList = z
  .string()
  .min(1)
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url({ error: 'ต้องเป็น URL เช่น http://localhost:5173' })).min(1));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: port.default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    /** origin ของ Frontend ที่อนุญาต คั่นด้วย comma */
    CORS_ORIGINS: originList,

    DB_SERVER: z.string().min(1),
    DB_PORT: port.default(1433),
    /** ตั้งเมื่อใช้ named instance (เช่น SQLEXPRESS) แทน port */
    DB_INSTANCE: z.string().min(1).optional(),
    DB_NAME: z.string().regex(/^[A-Za-z0-9_]+$/, 'ใช้ได้เฉพาะ A-Z, 0-9 และ _'),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_ENCRYPT: booleanString.default(true),
    /** ใช้เฉพาะ Dev ที่ SQL Server ใช้ certificate แบบ self-signed ห้ามเปิดใน production */
    DB_TRUST_SERVER_CERTIFICATE: booleanString.default(false),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).default(15000),
    DB_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),

    /** session หมดอายุเมื่อไม่ใช้งานกี่นาที (ไม่ติ๊ก Remember Me) */
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(720).default(60),
    /** อายุสูงสุดของ session ทุกแบบ และอายุของ Remember Me (ชั่วโมง) */
    SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(12),
    /** ใส่รหัสผ่านผิดติดกันกี่ครั้งจึงล็อกบัญชีชั่วคราว */
    LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    /** จำนวนครั้งที่เรียก POST /auth/login ได้ต่อ IP ต่อช่วงเวลา */
    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(20),
    LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    /** เปิด Swagger UI ที่ /api/docs (ใช้ได้เฉพาะเมื่อ NODE_ENV ไม่ใช่ production) */
    SWAGGER_ENABLED: booleanString.optional(),

    /** ตัวอ่านเอกสาร BE-5 มีเฉพาะ mock (claude เพิ่มใน BE-6) */
    AI_PROVIDER: z.enum(['mock'], { error: 'BE-5 รองรับเฉพาะ mock' }).default('mock'),
    /** worker ไม่มีงานแล้วรอกี่ ms ก่อนถามใหม่ */
    WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).max(600_000).default(5000),
    /** อายุ lock ของงาน (วินาที) worker ต่ออายุทุก 1/3 ของค่านี้ worker ตายแล้วงานจะถูกกู้หลังหมดอายุ */
    WORKER_LEASE_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
    /** เวลาสูงสุดต่องาน (วินาที) เกินแล้วถือเป็น error ชั่วคราวและ retry */
    WORKER_JOB_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(3600).default(300),
    /** PDF ที่มีตัวอักษร (ไม่นับช่องว่าง) น้อยกว่านี้ถือว่าเป็นภาพสแกน */
    PDF_MIN_TEXT_CHARS: z.coerce.number().int().min(1).max(10_000).default(50),
    /** จำลองเวลาที่ Mock AI ใช้ (ms) ไว้ลองปิด worker กลางงาน ห้ามตั้งใน production */
    MOCK_AI_DELAY_MS: z.coerce.number().int().min(0).max(120_000).default(0),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV !== 'production') return;
    if (cfg.MOCK_AI_DELAY_MS > 0) {
      ctx.addIssue({ code: 'custom', path: ['MOCK_AI_DELAY_MS'], message: 'production ห้ามตั้ง' });
    }
    if (!cfg.DB_ENCRYPT) {
      ctx.addIssue({ code: 'custom', path: ['DB_ENCRYPT'], message: 'production ต้องเป็น true' });
    }
    if (cfg.DB_TRUST_SERVER_CERTIFICATE) {
      ctx.addIssue({
        code: 'custom',
        path: ['DB_TRUST_SERVER_CERTIFICATE'],
        message: 'production ห้ามเป็น true ให้ติดตั้ง certificate ที่เครื่อง Backend เชื่อถือแทน',
      });
    }
    if (cfg.SWAGGER_ENABLED) {
      ctx.addIssue({ code: 'custom', path: ['SWAGGER_ENABLED'], message: 'production ห้ามเปิด Swagger UI' });
    }
  })
  .transform((cfg) => ({
    ...cfg,
    SWAGGER_ENABLED: cfg.SWAGGER_ENABLED ?? cfg.NODE_ENV === 'development',
  }));

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`ค่าใน backend/.env ไม่ถูกต้องหรือไม่ครบ:\n${issues.map((i) => `  - ${i}`).join('\n')}\nดูตัวอย่างที่ backend/.env.example`);
    this.name = 'EnvValidationError';
  }
}

/** ตรวจค่า env ถ้าผิดจะ throw EnvValidationError ที่บอกชื่อตัวแปรครบทุกตัว (ไม่แสดงค่า เพื่อไม่ให้รหัสผ่านหลุดลง log) */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // ค่าว่างใน .env (KEY=) ให้ถือว่าไม่ได้ตั้ง
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const key = issue.path.join('.') || '(root)';
      const missing = issue.code === 'invalid_type' && cleaned[key] === undefined;
      return missing ? `${key}: ยังไม่ได้ตั้งค่า` : `${key}: ${issue.message}`;
    });
    throw new EnvValidationError(issues);
  }
  return result.data;
}
