import type { Role } from '../domain/roles.js';

/** ผู้ใช้ที่ผ่าน authenticate แล้ว (middlewares/authenticate.ts) */
export interface AuthContext {
  sessionId: string;
  userId: string;
  userNo: string;
  username: string;
  fullName: string;
  email: string;
  role: Role;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
