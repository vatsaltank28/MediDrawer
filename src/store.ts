import { createContext, useContext } from 'react';
import type { Bottle, Drawer, Medicine } from './types';
import type { ToastMsg } from './components/ui';

/** Screen that Back returns to. */
export type Origin = 'home' | 'search';
export type Route =
  | { name: 'home' } | { name: 'search' }
  | { name: 'locate'; bottleId: string; from?: Origin } | { name: 'form'; bottleId?: string; medicineId?: string; from?: Origin }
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
