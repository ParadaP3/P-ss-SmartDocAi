import type { AuditAction, AuditResult } from '@/types';

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  LOGIN: 'เข้าสู่ระบบ',
  LOGOUT: 'ออกจากระบบ',
  UPLOAD: 'อัปโหลดเอกสาร',
  AI_EXTRACT: 'AI อ่านเอกสาร',
  MAPPING: 'จับคู่ Master Data',
  EDIT: 'แก้ไขข้อมูล',
  VALIDATE: 'ตรวจสอบข้อมูล',
  SUBMIT: 'ส่งขออนุมัติ',
  APPROVE: 'อนุมัติ',
  REJECT: 'ปฏิเสธ',
  RETURN: 'ส่งกลับแก้ไข',
  AUTO_APPROVED: 'อนุมัติอัตโนมัติ (Approval ปิด)',
  POST_SAP: 'ส่งข้อมูลเข้า SAP',
  VERIFY_SAP: 'ตรวจสอบผลใน SAP',
  RETRY: 'สั่งประมวลผลใหม่',
  USER: 'จัดการผู้ใช้งาน',
  SETTINGS: 'เปลี่ยนการตั้งค่า',
  CANCEL: 'ยกเลิกเอกสาร',
};

/** สีผลลัพธ์: color สำหรับ Timeline, tag สำหรับ antd Tag */
export const AUDIT_RESULT: Record<AuditResult, { color: string; tag: string }> = {
  SUCCESS: { color: '#16A34A', tag: 'success' },
  WARNING: { color: '#EA8A0C', tag: 'warning' },
  FAILED: { color: '#DC2626', tag: 'error' },
};
