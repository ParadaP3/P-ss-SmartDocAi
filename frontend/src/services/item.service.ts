import type { Item, ItemMapping } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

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
};
