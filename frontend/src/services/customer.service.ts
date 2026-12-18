import type { Customer, CustomerMapping } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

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
};
