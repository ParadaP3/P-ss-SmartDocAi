import type { MockDb } from './db-types';
import { createSeed } from './seed';

const STORAGE_KEY = 'pass-mock-db';
const DB_VERSION = 3; // v3: sampleFileUrl อิง BASE_URL (GitHub Pages)

type Listener = (db: MockDb) => void;

const load = (): MockDb => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.version === DB_VERSION) return parsed;
    }
  } catch {
    // ข้อมูลเสีย → สร้างใหม่
  }
  const seed = createSeed();
  persist(seed);
  return seed;
};

/** บันทึกเฉพาะ metadata ขนาดเล็ก — ไม่มีไฟล์ PDF หรือ Credential */
function persist(db: MockDb) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // LocalStorage เต็มหรือถูกปิด → ทำงานต่อในหน่วยความจำ
  }
}

localStorage.removeItem('pass-mock-db-v1'); // ล้าง key เก่าจาก Phase 1
let db: MockDb = load();
const listeners = new Set<Listener>();

export const mockStore = {
  get(): MockDb {
    return db;
  },
  /** แก้ไขข้อมูลแบบ immutable แล้วบันทึกลง LocalStorage และแจ้งผู้ติดตาม */
  update(mutator: (draft: MockDb) => MockDb | void): MockDb {
    const draft = structuredClone(db);
    const result = mutator(draft);
    db = result ?? draft;
    persist(db);
    listeners.forEach((l) => l(db));
    return db;
  },
  reset(): MockDb {
    db = createSeed();
    persist(db);
    listeners.forEach((l) => l(db));
    return db;
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
