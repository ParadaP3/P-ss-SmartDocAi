import type { Item, ItemMapping, ItemMappingRequest, MappingHistory } from '@/types';
import { mockStore } from '@/mocks/store';
import { itemMappingFor } from '@/utils/mapping';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { recordMappingChange, type MappingChangeResult } from './mapping-mock';
import { assertAccess, delay, nextId, notFound } from './mock-utils';

const FIELDS: { key: keyof ItemMapping; label: string }[] = [
  { key: 'customerName', label: 'Customer' },
  { key: 'customerItemCode', label: 'Customer Item Code' },
  { key: 'customerItemDescription', label: 'Customer Item Description' },
  { key: 'sapItemCode', label: 'SAP ItemCode' },
  { key: 'uom', label: 'UoM' },
  { key: 'conversionFactor', label: 'Conversion Factor' },
  { key: 'status', label: 'Mapping Status' },
];

export const itemService = {
  async listItems(search = ''): Promise<Item[]> {
    if (!USE_MOCK) return unwrap(http.get('/items', { params: { search } }));
    await delay(150);
    const s = search.toLowerCase();
    return mockStore.get().items.filter((i) => !s || i.itemCode.toLowerCase().includes(s) || i.itemName.toLowerCase().includes(s));
  },

  async listMappings(customerId?: string): Promise<ItemMapping[]> {
    if (!USE_MOCK) return unwrap(http.get('/item-mappings', { params: { customerId } }));
    await delay();
    return mockStore.get().itemMappings.filter((m) => !customerId || m.customerId === customerId);
  },

  /** เพิ่ม (ไม่ระบุ id) หรือแก้ไข Mapping — รายการใหม่และรายการ PENDING ที่จับคู่แล้วจะเป็น ACTIVE */
  async saveMapping(req: ItemMappingRequest, id?: string): Promise<MappingChangeResult> {
    if (!USE_MOCK) return unwrap(id ? http.put(`/item-mappings/${id}`, req) : http.post('/item-mappings', req));
    await delay();
    const { username } = assertAccess('itemMapping');
    if (!(req.conversionFactor > 0)) throw new Error('Conversion Factor ต้องมากกว่า 0');
    let result: MappingChangeResult = { completedDocuments: [] };
    mockStore.update((db) => {
      const customer = db.customers.find((c) => c.id === req.customerId);
      if (!customer) throw notFound('ลูกค้า', req.customerId);
      const item = db.items.find((i) => i.itemCode === req.sapItemCode);
      if (!item) throw notFound('SAP Item', req.sapItemCode);
      const before = db.itemMappings.find((m) => m.id === id);
      if (id && !before) throw notFound('Item Mapping', id);
      const dup = itemMappingFor(db.itemMappings, customer.id, req.customerItemCode);
      if (dup && dup.id !== id) throw new Error(`รหัสสินค้านี้ของลูกค้ามี Mapping อยู่แล้ว (${dup.id})`);
      const after: ItemMapping = {
        id: id ?? nextId('IMAP', db.itemMappings),
        customerId: customer.id,
        customerName: customer.cardName,
        customerItemCode: req.customerItemCode.trim(),
        customerItemDescription: req.customerItemDescription.trim(),
        sapItemCode: item.itemCode,
        sapItemName: item.itemName,
        uom: req.uom,
        conversionFactor: req.conversionFactor,
        status: before?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        updatedBy: username,
        updatedAt: new Date().toISOString(),
      };
      db.itemMappings = before ? db.itemMappings.map((m) => (m.id === id ? after : m)) : [after, ...db.itemMappings];
      result = recordMappingChange(db, 'ITEM', before ? 'แก้ไข Mapping' : 'เพิ่ม Mapping', before, after, FIELDS);
    });
    return result;
  },

  async setMappingActive(id: string, active: boolean): Promise<MappingChangeResult> {
    if (!USE_MOCK) return unwrap(http.put(`/item-mappings/${id}/status`, { active }));
    await delay();
    const { username } = assertAccess('itemMapping');
    let result: MappingChangeResult = { completedDocuments: [] };
    mockStore.update((db) => {
      const m = db.itemMappings.find((x) => x.id === id);
      if (!m) throw notFound('Item Mapping', id);
      if (active && !m.sapItemCode) throw new Error('ต้องเลือก SAP ItemCode ก่อนเปิดใช้งาน');
      const before = { ...m };
      Object.assign(m, { status: active ? 'ACTIVE' : 'INACTIVE', updatedBy: username, updatedAt: new Date().toISOString() });
      result = recordMappingChange(db, 'ITEM', active ? 'เปิดใช้งาน' : 'ปิดใช้งาน', before, m, FIELDS);
    });
    return result;
  },

  async listMappingHistory(id: string): Promise<MappingHistory[]> {
    if (!USE_MOCK) return unwrap(http.get(`/item-mappings/${id}/history`));
    await delay(100);
    return mockStore.get().mappingHistory.filter((h) => h.mappingType === 'ITEM' && h.mappingId === id);
  },
};
