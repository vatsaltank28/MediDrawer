export type BottleStatus = 'available' | 'low' | 'empty';
export const BOTTLE_STATUSES: BottleStatus[] = ['available', 'low', 'empty'];

export interface Medicine {
  id: string;
  name: string;
  altNames: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Bottle {
  id: string;
  medicineId: string;
  potency: string;       // kept exactly as typed (30C, 200, 1M, Q ...)
  volumeMl: number | string; // 25, 100, 'red' or 'blue'
  drawer: number;        // 1..4
  sectionId: string;     // S1
  rowId: string;         // R1
  positionId: string;    // P1
  locationCode: string;  // D1-S1-R1-P1 (unique: one bottle per position)
  status: BottleStatus;
  dateAdded: string;
  lastUpdated: string;
}

/** Physical layout: sections front-to-back, honeycomb rows inside, N positions per row. */
export interface RowLayout { id: string; positions: number }
export interface SectionLayout { id: string; rows: RowLayout[] }
export interface Point { x: number; y: number } // normalised 0..1 over the photo

export interface Drawer {
  id: number;
  sections: SectionLayout[];
  coords: Record<string, Point>;  // locationCode -> calibrated point on photo
  markerSize: number;             // marker radius as fraction of photo width
  photoUpdatedAt?: string;
}

export interface DrawerPhoto { drawerId: number; blob: Blob }

export interface Activity {
  id?: number;
  ts: string;
  action: string;   // translation key
  detail: string;   // language-neutral detail
}

export const POTENCIES = ['Q', '6', '30', '200', '1M', '10M', '50M', 'CM'];
export const BOTTLE_SIZES = ['25', '100', 'red', 'blue'];
export const fmtSize = (v: number | string) => (/^\d+(\.\d+)?$/.test(String(v)) ? `${v} ML` : String(v).toUpperCase());

export type Lang = 'en' | 'gu';

export const locationCode = (d: number, s: string, r: string, p: string) => `D${d}-${s}-${r}-${p}`;
export const LOC_RE = /^D([1-4])-(S\d+)-(R\d+)-(P\d+)$/;

export function drawerHasLocation(d: Drawer, s: string, r: string, p: string) {
  const sec = d.sections.find((x) => x.id === s);
  const row = sec?.rows.find((x) => x.id === r);
  const n = Number(p.slice(1));
  return !!row && Number.isInteger(n) && n >= 1 && n <= row.positions;
}

export function allLocations(d: Drawer) {
  const out: { code: string; s: string; r: string; p: string }[] = [];
  for (const s of d.sections) for (const r of s.rows) for (let i = 1; i <= r.positions; i++)
    out.push({ code: locationCode(d.id, s.id, r.id, `P${i}`), s: s.id, r: r.id, p: `P${i}` });
  return out;
}
