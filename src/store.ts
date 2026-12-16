import { createContext, useContext } from 'react';
import type { Bottle, Drawer, Medicine } from './types';
import type { ToastMsg } from './components/ui';

export type Route =
  | { name: 'home' } | { name: 'locate'; bottleId: string } | { name: 'form'; bottleId?: string; medicineId?: string }
  | { name: 'drawers' } | { name: 'data' } | { name: 'history' };

export interface AppData {
  medicines: Medicine[]; bottles: Bottle[]; drawers: Drawer[];
  refresh: () => Promise<void>;
  go: (r: Route) => void;
  toast: (m: ToastMsg) => void;
  medById: Map<string, Medicine>;
}
export const DataCtx = createContext<AppData>(null as unknown as AppData);
export const useData = () => useContext(DataCtx);
