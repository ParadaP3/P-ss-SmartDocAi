import type { AppSettings } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

export const settingsService = {
  async get(): Promise<AppSettings> {
    if (!USE_MOCK) return unwrap(http.get('/settings'));
    await delay();
    return mockStore.get().settings;
  },
};
