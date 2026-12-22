import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // test ห้ามอ่าน backend/.env จริง ค่าที่ใช้ตั้งใน tests/setup.ts
    setupFiles: ['tests/setup.ts'],
    restoreMocks: true,
  },
});
