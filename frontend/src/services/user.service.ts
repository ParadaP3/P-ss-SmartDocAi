import type { User } from '@/types';
import { mockStore } from '@/mocks/store';
import { USE_MOCK } from './config';
import { http, unwrap } from './http';
import { delay } from './mock-utils';

export const userService = {
  async list(): Promise<User[]> {
    if (!USE_MOCK) return unwrap(http.get('/users'));
    await delay();
    return mockStore.get().users;
  },
};
