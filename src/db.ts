import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Activity, Bottle, Drawer, DrawerPhoto, Medicine } from './types';

interface MDSchema extends DBSchema {
  medicines: { key: string; value: Medicine };
  bottles: { key: string; value: Bottle; indexes: { medicineId: string; locationCode: string } };
  drawers: { key: number; value: Drawer };
  photos: { key: number; value: DrawerPhoto };
  activity: { key: number; value: Activity; indexes: { ts: string } };
  settings: { key: string; value: { key: string; value: unknown } };
}
export type StoreName = 'medicines' | 'bottles' | 'drawers' | 'photos' | 'activity' | 'settings';

let dbp: Promise<IDBPDatabase<MDSchema>> | null = null;

export function db() {
  if (!dbp) {
    dbp = openDB<MDSchema>('medidrawer', 1, {
      upgrade(d) {
        d.createObjectStore('medicines', { keyPath: 'id' });
        const b = d.createObjectStore('bottles', { keyPath: 'id' });
        b.createIndex('medicineId', 'medicineId');
        // Hard guarantee in the database itself: one bottle per position.
        b.createIndex('locationCode', 'locationCode', { unique: true });
        d.createObjectStore('drawers', { keyPath: 'id' });
        d.createObjectStore('photos', { keyPath: 'drawerId' });
        d.createObjectStore('activity', { keyPath: 'id', autoIncrement: true }).createIndex('ts', 'ts');
        d.createObjectStore('settings', { keyPath: 'key' });
      },
    });
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbp;
}

export const now = () => new Date().toISOString();
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export const emptyDrawer = (id: number): Drawer => ({ id, sections: [], coords: {}, markerSize: 0.03 });

export async function getAll() {
  const d = await db();
  const [medicines, bottles, drawers] = await Promise.all([d.getAll('medicines'), d.getAll('bottles'), d.getAll('drawers')]);
  const byId = new Map(drawers.map((x) => [x.id, x]));
  return { medicines, bottles, drawers: [1, 2, 3, 4].map((i) => byId.get(i) ?? emptyDrawer(i)) };
}

export const getPhoto = async (id: number) => (await db()).get('photos', id);

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await (await db()).get('settings', key);
  return row ? (row.value as T) : fallback;
}
export async function setSetting(key: string, value: unknown) {
  await (await db()).put('settings', { key, value });
}

export async function getActivity(limit = 500) {
  const d = await db();
  const out: Activity[] = [];
  let cur = await d.transaction('activity').store.index('ts').openCursor(null, 'prev');
  while (cur && out.length < limit) { out.push(cur.value); cur = await cur.continue(); }
  return out;
}

export class LocationTakenError extends Error {
  constructor(public code: string) { super(`Position ${code} is already occupied`); }
}

/** Every write below resolves only after IndexedDB commits the transaction. */
export async function saveBottle(bottle: Bottle, medicine: Medicine, action: string) {
  const d = await db();
  const tx = d.transaction(['bottles', 'medicines', 'activity'], 'readwrite');
  const existing = await tx.objectStore('bottles').index('locationCode').get(bottle.locationCode);
  if (existing && existing.id !== bottle.id) { tx.abort(); tx.done.catch(() => {}); throw new LocationTakenError(bottle.locationCode); }
  const old = await tx.objectStore('bottles').get(bottle.id);
  await tx.objectStore('medicines').put(medicine);
  await tx.objectStore('bottles').put(bottle);
  // Drop a medicine left without bottles after a rename/merge.
  if (old && old.medicineId !== bottle.medicineId) {
    const rest = await tx.objectStore('bottles').index('medicineId').count(old.medicineId);
    if (rest === 0) await tx.objectStore('medicines').delete(old.medicineId);
  }
  await tx.objectStore('activity').add({ ts: now(), action, detail: `${medicine.name} ${bottle.potency} ${bottle.volumeMl} · ${bottle.id} · ${bottle.locationCode}` });
  await tx.done;
}

export async function deleteBottle(b: Bottle, medName: string) {
  const d = await db();
  const tx = d.transaction(['bottles', 'medicines', 'activity'], 'readwrite');
  await tx.objectStore('bottles').delete(b.id);
  const rest = await tx.objectStore('bottles').index('medicineId').count(b.medicineId);
  if (rest === 0) await tx.objectStore('medicines').delete(b.medicineId);
  await tx.objectStore('activity').add({ ts: now(), action: 'bottleDeleted', detail: `${medName} ${b.potency} ${b.volumeMl} · ${b.id} · ${b.locationCode}` });
  await tx.done;
}

export async function saveDrawer(drawer: Drawer, action = 'layoutSaved') {
  const d = await db();
  const tx = d.transaction(['drawers', 'activity'], 'readwrite');
  await tx.objectStore('drawers').put(drawer);
  await tx.objectStore('activity').add({ ts: now(), action, detail: `D${drawer.id}` });
  await tx.done;
}

export async function savePhoto(drawer: Drawer, blob: Blob) {
  const d = await db();
  const tx = d.transaction(['photos', 'drawers', 'activity'], 'readwrite');
  await tx.objectStore('photos').put({ drawerId: drawer.id, blob });
  await tx.objectStore('drawers').put({ ...drawer, photoUpdatedAt: now() });
  await tx.objectStore('activity').add({ ts: now(), action: 'photoSaved', detail: `D${drawer.id}` });
  await tx.done;
}

/** Apply a batch of medicine/bottle upserts and drawer layout additions atomically (CSV import). All or nothing. */
export async function applyImport(meds: Medicine[], bottles: Bottle[], detail: string, drawers: Drawer[] = []) {
  const d = await db();
  const tx = d.transaction(['bottles', 'medicines', 'drawers', 'activity'], 'readwrite');
  for (const x of drawers) await tx.objectStore('drawers').put(x);
  for (const m of meds) await tx.objectStore('medicines').put(m);
  for (const b of bottles) await tx.objectStore('bottles').put(b);
  await tx.objectStore('activity').add({ ts: now(), action: 'csvImported', detail });
  await tx.done;
}

export interface FullDump {
  medicines: Medicine[]; bottles: Bottle[]; drawers: Drawer[]; photos: DrawerPhoto[];
  activity: Activity[]; settings: { key: string; value: unknown }[];
}

export async function dumpAll(): Promise<FullDump> {
  const d = await db();
  const [medicines, bottles, drawers, photos, activity, settings] = await Promise.all([
    d.getAll('medicines'), d.getAll('bottles'), d.getAll('drawers'), d.getAll('photos'), d.getAll('activity'), d.getAll('settings'),
  ]);
  return { medicines, bottles, drawers, photos, activity, settings };
}

/** Replace everything with a backup in one transaction. If it fails, nothing changes. */
export async function replaceAll(dump: FullDump) {
  const d = await db();
  const names: StoreName[] = ['medicines', 'bottles', 'drawers', 'photos', 'activity', 'settings'];
  const tx = d.transaction(names, 'readwrite');
  for (const n of names) await tx.objectStore(n).clear();
  for (const m of dump.medicines) await tx.objectStore('medicines').put(m);
  for (const b of dump.bottles) await tx.objectStore('bottles').put(b);
  for (const x of dump.drawers) await tx.objectStore('drawers').put(x);
  for (const p of dump.photos) await tx.objectStore('photos').put(p);
  for (const a of dump.activity) { const { id: _drop, ...rest } = a; await tx.objectStore('activity').add(rest); }
  for (const s of dump.settings) await tx.objectStore('settings').put(s);
  await tx.objectStore('activity').add({ ts: now(), action: 'backupRestored', detail: `${dump.bottles.length} bottles` });
  await tx.done;
}

export async function logActivity(action: string, detail: string) {
  await (await db()).add('activity', { ts: now(), action, detail });
}
