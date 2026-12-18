import type { SalesOrder } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay, notFound } from './mock-utils';

export const salesOrderService = {
  async listPosted(): Promise<SalesOrder[]> {
    if (!USE_MOCK) return unwrap(http.get('/sales-orders'));
    await delay();
    return mockStore
      .get()
      .salesOrders.filter((s) => s.status === 'POSTED')
      .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
  },

  async get(id: string): Promise<SalesOrder> {
    if (!USE_MOCK) return unwrap(http.get(`/sales-orders/${id}`));
    await delay(150);
    const so = mockStore.get().salesOrders.find((s) => s.id === id);
    if (!so) throw notFound('Sales Order', id);
    return so;
  },
};
