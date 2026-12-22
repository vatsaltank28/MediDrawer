import { BOTTLE_SIZES, POTENCIES, type Bottle, type Medicine } from './types';

export type SortKey = 'nameAsc' | 'nameDesc' | 'addedDesc' | 'addedAsc' | 'location';
export const SORT_KEYS: SortKey[] = ['nameAsc', 'nameDesc', 'addedDesc', 'addedAsc', 'location'];

/** q / potency / size always look through every bottle; drawer + section only browse. '' and 0 mean "any". */
export interface Filters { q: string; potency: string; size: string; drawer: number; section: string; sort: SortKey }
export const NO_FILTERS: Filters = { q: '', potency: '', size: '', drawer: 0, section: '', sort: 'nameAsc' };

/** Searching drops the drawer/section choice, and choosing a drawer/section drops the search. */
export const withSearch = (f: Filters, s: Partial<Pick<Filters, 'q' | 'potency' | 'size'>>): Filters => ({ ...f, ...s, drawer: 0, section: '' });
export const withPlace = (f: Filters, drawer: number, section = ''): Filters => ({ ...NO_FILTERS, sort: f.sort, drawer, section });
export const isFiltered = (f: Filters) => !!(f.q.trim() || f.potency || f.size || f.drawer);

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const potKey = (p: string) => p.trim().toUpperCase();
const sizeKey = (v: string | number) => String(v).toLowerCase();
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

// Q / mother tincture first, then 6, 30, 200, then 1M, 10M, 50M, CM
const potencyRank = (p: string) => {
  const s = potKey(p);
  if (s === 'Q' || s === 'MT' || s === 'Ø') return -1;
  if (s === 'CM') return 100000;
  const m = /^(\d+(?:\.\d+)?)\s*(M)?/.exec(s);
  return m ? Number(m[1]) * (m[2] ? 1000 : 1) : 1e9;
};
export const byPotency = (a: string, b: string) => potencyRank(a) - potencyRank(b) || a.localeCompare(b);

export const potencyOptions = (bottles: Bottle[]) => [...new Set([...POTENCIES, ...bottles.map((b) => potKey(b.potency))])].sort(byPotency);
export const sizeOptions = (bottles: Bottle[]) => [...new Set([...BOTTLE_SIZES, ...bottles.map((b) => sizeKey(b.volumeMl))])];

function matchesText(b: Bottle, m: Medicine | undefined, nq: string) {
  if (!nq) return true;
  if (!m) return false;
  const names = [m.name, ...m.altNames].map(norm);
  if (names.some((n) => n.includes(nq))) return true;
  // "arnica 200" style: last word can be a potency
  const p = norm(b.potency);
  if (!p || !nq.endsWith(p)) return false;
  const rest = nq.slice(0, -p.length);
  return !!rest && names.some((n) => n.startsWith(rest));
}

export const byLocation = (a: Bottle, b: Bottle) =>
  a.drawer - b.drawer || natural(a.sectionId, b.sectionId) || natural(a.rowId, b.rowId) || natural(a.positionId, b.positionId);

export function findBottles(bottles: Bottle[], medById: Map<string, Medicine>, f: Filters): Bottle[] {
  const nq = norm(f.q);
  const name = (b: Bottle) => medById.get(b.medicineId)?.name ?? '';
  const added = (b: Bottle) => Date.parse(b.dateAdded) || 0;
  const tie = (a: Bottle, b: Bottle) => byPotency(a.potency, b.potency) || byLocation(a, b);
  const byName = (a: Bottle, b: Bottle) => natural(name(a), name(b));
  const cmp: Record<SortKey, (a: Bottle, b: Bottle) => number> = {
    nameAsc: (a, b) => byName(a, b) || tie(a, b),
    nameDesc: (a, b) => byName(b, a) || tie(a, b),
    addedAsc: (a, b) => added(a) - added(b) || byName(a, b) || tie(a, b),
    addedDesc: (a, b) => added(b) - added(a) || byName(a, b) || tie(a, b),
    location: byLocation,
  };
  return bottles
    .filter((b) => (!f.potency || potKey(b.potency) === potKey(f.potency))
      && (!f.size || sizeKey(b.volumeMl) === sizeKey(f.size))
      && (!f.drawer || b.drawer === f.drawer)
      && (!f.section || b.sectionId === f.section)
      && matchesText(b, medById.get(b.medicineId), nq))
    .sort(cmp[f.sort]);
}

export interface SectionGroup { key: string; drawer: number; section: string; count: number; rows: { row: string; bottles: Bottle[] }[] }

/** Group a location-sorted list into sections, then rows. */
export function groupBySection(list: Bottle[]): SectionGroup[] {
  const out: SectionGroup[] = [];
  for (const b of list) {
    const key = `D${b.drawer}-${b.sectionId}`;
    let g = out[out.length - 1];
    if (g?.key !== key) out.push(g = { key, drawer: b.drawer, section: b.sectionId, count: 0, rows: [] });
    let r = g.rows[g.rows.length - 1];
    if (r?.row !== b.rowId) g.rows.push(r = { row: b.rowId, bottles: [] });
    r.bottles.push(b); g.count++;
  }
  return out;
}
