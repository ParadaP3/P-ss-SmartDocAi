import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // test ห้ามอ่าน backend/.env จริง ค่าที่ใช้ตั้งใน tests/setup.ts
    setupFiles: ['tests/setup.ts'],
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'] } },
      {
        extends: true,
        // DB test แต่ละข้อถือ transaction ไว้จน rollback ถ้ารันหลายไฟล์พร้อมกัน UPDATE จะรอ lock ของกันและกันจน LOCK_TIMEOUT
        // จึงรันทีละไฟล์ (BE-5 พบเมื่อมี DB test สองไฟล์)
        test: { name: 'db', include: ['tests/db/**/*.test.ts'], fileParallelism: false },
      },
    ],
  },
});
