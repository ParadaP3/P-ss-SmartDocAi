export type AuditAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'UPLOAD'
  | 'AI_EXTRACT'
  | 'MAPPING'
  | 'EDIT'
  | 'VALIDATE'
  | 'SUBMIT'
  | 'APPROVE'
  | 'REJECT'
  | 'RETURN'
  | 'AUTO_APPROVED'
  | 'POST_SAP'
  | 'VERIFY_SAP'
  | 'RETRY'
  | 'USER'
  | 'SETTINGS'
  | 'CANCEL';

export type AuditResult = 'SUCCESS' | 'FAILED' | 'WARNING';

export interface AuditLog {
  id: string;
  timestamp: string;
  username: string;
  action: AuditAction;
  documentId?: string;
  fieldName?: string;
  oldValue?: string;
  newValue?: string;
  result: AuditResult;
  remark?: string;
}
