import type { DocumentStatus, PoDocument } from './document';
import type { AuditResult } from './audit';
import type { AuthUser, User } from './user';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PageQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface LoginRequest {
  username: string;
  password: string;
  remember: boolean;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ResetPasswordResponse {
  /** แสดงครั้งเดียว ห้ามเก็บหรือลง log */
  temporaryPassword: string;
}

export interface DocumentQuery extends PageQuery {
  status?: DocumentStatus[];
  customerId?: string;
  from?: string;
  to?: string;
}

export interface UploadDocumentRequest {
  fileName: string;
  fileType: string;
  fileSize: number;
  sha256: string;
}

export interface ApprovalActionRequest {
  documentId: string;
  action: 'APPROVE' | 'REJECT' | 'RETURN';
  reason?: string;
}

export interface ApprovalListItem extends PoDocument {
  validation: { errors: number; warnings: number };
}

export interface AuditQuery extends PageQuery {
  action?: string;
  username?: string;
  documentId?: string;
  result?: AuditResult;
  from?: string;
  to?: string;
}

export interface CustomerMappingRequest {
  customerNameFromDocument: string;
  customerTaxId: string;
  sapCardCode: string;
}

export interface ItemMappingRequest {
  customerId: string;
  customerItemCode: string;
  customerItemDescription: string;
  sapItemCode: string;
  uom: string;
  conversionFactor: number;
}

export type UserRequest = Pick<User, 'username' | 'fullName' | 'email' | 'department' | 'role'>;
