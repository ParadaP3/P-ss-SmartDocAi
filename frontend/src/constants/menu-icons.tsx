import type { ReactNode } from 'react';
import {
  Activity,
  CheckSquare,
  FileSearch,
  FileText,
  History,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  Upload,
  Users,
  UserSquare2,
} from 'lucide-react';
import type { PageKey } from './routes';

const s = 18;

export const MENU_ICONS: Record<PageKey, ReactNode> = {
  dashboard: <LayoutDashboard size={s} />,
  upload: <Upload size={s} />,
  documents: <FileText size={s} />,
  review: <FileSearch size={s} />,
  approval: <CheckSquare size={s} />,
  salesOrders: <History size={s} />,
  customerMapping: <UserSquare2 size={s} />,
  itemMapping: <Package size={s} />,
  processing: <Activity size={s} />,
  auditLog: <ScrollText size={s} />,
  users: <Users size={s} />,
  settings: <Settings size={s} />,
};
