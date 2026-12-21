import type { Customer, CustomerMapping, CustomerMappingRequest, MappingHistory } from '@/types';
import { mockStore } from '@/mocks/store';
import { customerMappingFor } from '@/utils/mapping';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { recordMappingChange, type MappingChangeResult } from './mapping-mock';
import { assertAccess, delay, nextId, notFound } from './mock-utils';

const FIELDS: { key: keyof CustomerMapping; label: string }[] = [
  { key: 'customerNameFromDocument', label: 'Customer Name from Document' },
  { key: 'customerTaxId', label: 'Customer Tax ID' },
  { key: 'sapCardCode', label: 'SAP CardCode' },
  { key: 'status', label: 'Mapping Status' },
];

export const customerService = {
  async listCustomers(search = ''): Promise<Customer[]> {
    if (!USE_MOCK) return unwrap(http.get('/customers', { params: { search } }));
    await delay(150);
    const s = search.toLowerCase();
    return mockStore.get().customers.filter((c) => !s || c.cardCode.toLowerCase().includes(s) || c.cardName.toLowerCase().includes(s));
  },

  async listMappings(): Promise<CustomerMapping[]> {
    if (!USE_MOCK) return unwrap(http.get('/customer-mappings'));
    await delay();
    return mockStore.get().customerMappings;
  },

  /** เพิ่ม (ไม่ระบุ id) หรือแก้ไข Mapping — รายการใหม่และรายการ PENDING ที่จับคู่แล้วจะเป็น ACTIVE */
  async saveMapping(req: CustomerMappingRequest, id?: string): Promise<MappingChangeResult> {
    if (!USE_MOCK) return unwrap(id ? http.put(`/customer-mappings/${id}`, req) : http.post('/customer-mappings', req));
    await delay();
    const { username } = assertAccess('customerMapping');
    let result: MappingChangeResult = { completedDocuments: [] };
    mockStore.update((db) => {
      const customer = db.customers.find((c) => c.cardCode === req.sapCardCode);
      if (!customer) throw notFound('SAP Business Partner', req.sapCardCode);
      const before = db.customerMappings.find((m) => m.id === id);
      if (id && !before) throw notFound('Customer Mapping', id);
      const dup = customerMappingFor(db.customerMappings, req.customerNameFromDocument);
      if (dup && dup.id !== id) throw new Error(`ชื่อลูกค้านี้มี Mapping อยู่แล้ว (${dup.id})`);
      const after: CustomerMapping = {
        id: id ?? nextId('CMAP', db.customerMappings),
        customerNameFromDocument: req.customerNameFromDocument.trim(),
        customerTaxId: req.customerTaxId.trim(),
        sapCardCode: customer.cardCode,
        sapCardName: customer.cardName,
        status: before?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        updatedBy: username,
        updatedAt: new Date().toISOString(),
      };
      db.customerMappings = before ? db.customerMappings.map((m) => (m.id === id ? after : m)) : [after, ...db.customerMappings];
      result = recordMappingChange(db, 'CUSTOMER', before ? 'แก้ไข Mapping' : 'เพิ่ม Mapping', before, after, FIELDS);
    });
    return result;
  },

  async setMappingActive(id: string, active: boolean): Promise<MappingChangeResult> {
    if (!USE_MOCK) return unwrap(http.put(`/customer-mappings/${id}/status`, { active }));
    await delay();
    const { username } = assertAccess('customerMapping');
    let result: MappingChangeResult = { completedDocuments: [] };
    mockStore.update((db) => {
      const m = db.customerMappings.find((x) => x.id === id);
      if (!m) throw notFound('Customer Mapping', id);
      if (active && !m.sapCardCode) throw new Error('ต้องเลือก SAP CardCode ก่อนเปิดใช้งาน');
      const before = { ...m };
      Object.assign(m, { status: active ? 'ACTIVE' : 'INACTIVE', updatedBy: username, updatedAt: new Date().toISOString() });
      result = recordMappingChange(db, 'CUSTOMER', active ? 'เปิดใช้งาน' : 'ปิดใช้งาน', before, m, FIELDS);
    });
    return result;
  },

  async listMappingHistory(id: string): Promise<MappingHistory[]> {
    if (!USE_MOCK) return unwrap(http.get(`/customer-mappings/${id}/history`));
    await delay(100);
    return mockStore.get().mappingHistory.filter((h) => h.mappingType === 'CUSTOMER' && h.mappingId === id);
  },
};
