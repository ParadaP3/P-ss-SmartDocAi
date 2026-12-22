import axios, { AxiosError } from 'axios';
import { API_BASE_URL } from './config';
import { clearSession, getSessionToken } from './session';

/** Axios instance สำหรับ Backend (Frontend ไม่เรียก SAP / SQL Server โดยตรง) */
export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});

/** error จาก Backend: message เป็นภาษาไทยที่แสดงให้ผู้ใช้ได้ (API_CONTRACT.md ข้อ 1) */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** แจ้ง AuthContext เมื่อ session หมดอายุหรือถูกยกเลิก */
export const SESSION_EXPIRED_EVENT = 'pass:session-expired';

/** endpoint ที่ 401 หมายถึงกรอกข้อมูลผิด ไม่ใช่ session หมดอายุ */
const NO_LOGOUT_ON_401 = ['/auth/login'];

interface ErrorBody {
  message?: string;
  code?: string;
  requestId?: string;
}

const fallbackMessage = (e: AxiosError) => {
  if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT') return 'Backend ตอบช้าเกินกำหนด กรุณาลองใหม่';
  if (!e.response) return 'ไม่สามารถติดต่อ Backend ได้ กรุณาตรวจสอบการเชื่อมต่อ';
  return `เกิดข้อผิดพลาด (HTTP ${e.response.status})`;
};

http.interceptors.request.use((config) => {
  const token = getSessionToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** request แบบ responseType: 'blob' (ไฟล์ต้นฉบับ) ได้ error body เป็น Blob ต้องอ่านเป็น JSON เอง */
const readBody = async (data: unknown): Promise<ErrorBody> => {
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      return JSON.parse(await data.text()) as ErrorBody;
    } catch {
      return {};
    }
  }
  return (data ?? {}) as ErrorBody;
};

http.interceptors.response.use(
  (res) => res,
  async (e: unknown) => {
    if (!axios.isAxiosError(e)) return Promise.reject(e);
    const body = await readBody(e.response?.data);
    const status = e.response?.status ?? 0;
    if (status === 401 && !NO_LOGOUT_ON_401.some((p) => e.config?.url?.endsWith(p))) {
      clearSession();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return Promise.reject(
      new ApiError(typeof body.message === 'string' && body.message ? body.message : fallbackMessage(e), status, body.code ?? 'HTTP_ERROR', body.requestId),
    );
  },
);

export const unwrap = <T>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);
