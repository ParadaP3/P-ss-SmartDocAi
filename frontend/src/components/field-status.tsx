import type { ReactNode } from 'react';
import { Tooltip } from 'antd';
import type { ValidationResult } from '@/types';
import { fieldIssue } from '@/utils/so-validation';

export interface FieldState {
  status?: 'error' | 'warning';
  message?: string;
}

/**
 * สถานะ highlight ของ field:
 * - error  = Validation ERROR (เช่น Mapping ไม่สำเร็จ)
 * - warning = Validation WARNING หรือ AI อ่านไม่มั่นใจ
 */
export const getFieldState = (results: ValidationResult[], field: string, lineNum: number | undefined, lowConfidence: boolean): FieldState => {
  const issue = fieldIssue(results, field, lineNum);
  if (issue?.level === 'ERROR') return { status: 'error', message: issue.message };
  if (lowConfidence) return { status: 'warning', message: issue?.message ?? 'AI อ่านค่านี้ไม่มั่นใจ กรุณาตรวจสอบกับเอกสารต้นฉบับ' };
  if (issue?.level === 'WARNING') return { status: 'warning', message: issue.message };
  return {};
};

export const FieldTip = ({ state, children }: { state: FieldState; children: ReactNode }) =>
  state.message ? (
    <Tooltip title={state.message} color={state.status === 'error' ? '#B91C1C' : '#C2410C'}>
      <div>{children}</div>
    </Tooltip>
  ) : (
    <>{children}</>
  );
