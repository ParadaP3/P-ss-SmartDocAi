/** รูป response ตาม frontend/src/types/api.ts และ backend/docs/API_CONTRACT.md ข้อ 1 */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiError {
  success: false;
  data: null;
  message: string;
  code: string;
  requestId: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
