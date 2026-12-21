import type { CustomerMapping, ItemMapping, MappingHistory } from '@/types';
import type { MockDb } from '@/mocks/db-types';
import { pushAudit, refreshMappings } from '@/mocks/workflow';
import { genId } from '@/utils/id';

type AnyMapping = CustomerMapping | ItemMapping;

/** ผลของการแก้ไข Mapping: เอกสาร NEED_MAPPING ที่จับคู่ครบและพร้อมตรวจสอบแล้ว */
export interface MappingChangeResult {
  completedDocuments: string[];
}

/** แสดงค่าว่างเป็น undefined เพื่อให้ประวัติไม่มีข้อความว่าง */
const text = (v: unknown) => (v === undefined || v === '' ? undefined : String(v));

/** บันทึก Mapping History + Audit Log ราย field ที่เปลี่ยน แล้วจับคู่เอกสารที่ค้างอยู่ใหม่ */
export const recordMappingChange = <T extends AnyMapping>(
  db: MockDb,
  mappingType: MappingHistory['mappingType'],
  action: string,
  before: T | undefined,
  after: T,
  fields: { key: keyof T; label: string }[],
): MappingChangeResult => {
  fields
    .filter((f) => before?.[f.key] !== after[f.key])
    .forEach((f) => {
      const oldValue = text(before?.[f.key]);
      const newValue = text(after[f.key]);
      db.mappingHistory.unshift({
        id: genId('MH'),
        mappingId: after.id,
        mappingType,
        action: `${action} · ${f.label}`,
        oldValue,
        newValue,
        changedBy: after.updatedBy,
        changedAt: after.updatedAt,
      });
      pushAudit(db, { username: after.updatedBy, action: 'MAPPING', fieldName: `${after.id} ${f.label}`, oldValue, newValue, result: 'SUCCESS', remark: action });
    });
  return { completedDocuments: refreshMappings(db) };
};
