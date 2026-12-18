export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api';

/** ค่าเริ่มต้นใช้ Mock Data เว้นแต่ตั้ง VITE_USE_MOCK_DATA=false */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK_DATA !== 'false';
