import axios from 'axios';
import { API_BASE_URL } from './config';
import { getSessionToken } from './session';

/** Axios instance สำหรับ Backend ในอนาคต (Frontend ไม่เรียก SAP / SQL Server โดยตรง) */
export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});

http.interceptors.request.use((config) => {
  const token = getSessionToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const unwrap = <T>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);
