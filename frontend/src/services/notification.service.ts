import type { AppNotification } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

export const notificationService = {
  async list(): Promise<AppNotification[]> {
    if (!USE_MOCK) return unwrap(http.get('/notifications'));
    await delay(100);
    return mockStore.get().notifications;
  },

  async markAllRead(): Promise<void> {
    if (!USE_MOCK) return unwrap(http.post('/notifications/read-all'));
    mockStore.update((db) => {
      db.notifications.forEach((n) => (n.read = true));
    });
  },
};
