import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import JSZip from 'jszip';
import * as db from '../src/db';
import { inventoryToCsv, parseCsv, planImport, CSV_COLUMNS } from '../src/csv';
import { readBackup } from '../src/backup';
import { dictionaries } from '../src/i18n';
import { allLocations, type Bottle, type Drawer, type Medicine } from '../src/types';

const ts = '2026-12-16T10:00:00.000Z';
const drawer = (id: number): Drawer => ({ id, markerSize: 0.03, coords: {}, sections: [
  { id: 'S1', rows: [{ id: 'R1', positions: 5 }, { id: 'R2', positions: 4 }] },
  { id: 'S2', rows: [{ id: 'R1', positions: 6 }] } ] });
const med = (id: string, name: string, alt: string[] = []): Medicine => ({ id, name, altNames: alt, createdAt: ts, updatedAt: ts });
const btl = (id: string, medicineId: string, d: number, s: string, r: string, p: string, potency = '30', volumeMl = 30): Bottle => ({
  id, medicineId, potency, volumeMl, drawer: d, sectionId: s, rowId: r, positionId: p, locationCode: `D${d}-${s}-${r}-${p}`,
  status: 'available', dateAdded: ts, lastUpdated: ts });

async function reset() {
  const d = await db.db();
  const tx = d.transaction(['medicines', 'bottles', 'drawers', 'photos', 'activity', 'settings'], 'readwrite');
  for (const n of tx.objectStoreNames) await tx.objectStore(n as never).clear();
  await tx.done;
  for (const i of [1, 2, 3, 4]) await db.saveDrawer(drawer(i));
}

beforeEach(reset);

describe('IndexedDB data layer', () => {
  it('saves, reads and logs a bottle', async () => {
    await db.saveBottle(btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), med('M1', 'Arnica Montana', ['Arn']), 'bottleAdded');
    const all = await db.getAll();
    expect(all.bottles).toHaveLength(1);
    expect(all.medicines[0].name).toBe('Arnica Montana');
    expect((await db.getActivity()).some((a) => a.action === 'bottleAdded')).toBe(true);
  });

  it('never allows two bottles in one position', async () => {
    await db.saveBottle(btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), med('M1', 'Arnica'), 'bottleAdded');
    await expect(db.saveBottle(btl('B2', 'M2', 1, 'S1', 'R1', 'P1'), med('M2', 'Nux'), 'bottleAdded')).rejects.toBeInstanceOf(db.LocationTakenError);
    const all = await db.getAll();
    expect(all.bottles).toHaveLength(1);
    expect(all.medicines).toHaveLength(1); // failed save left nothing behind
  });

  it('allows moving a bottle and editing it in place', async () => {
    await db.saveBottle(btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), med('M1', 'Arnica'), 'bottleAdded');
    await db.saveBottle(btl('B1', 'M1', 1, 'S1', 'R1', 'P1', '200'), med('M1', 'Arnica'), 'bottleUpdated');
    await db.saveBottle(btl('B1', 'M1', 2, 'S2', 'R1', 'P3', '200'), med('M1', 'Arnica'), 'bottleUpdated');
    const [b] = (await db.getAll()).bottles;
    expect(b.locationCode).toBe('D2-S2-R1-P3');
    expect(b.potency).toBe('200');
  });

  it('deletes a bottle and its now-unused medicine', async () => {
    const b = btl('B1', 'M1', 1, 'S1', 'R1', 'P1');
    await db.saveBottle(b, med('M1', 'Arnica'), 'bottleAdded');
    await db.deleteBottle(b, 'Arnica');
    const all = await db.getAll();
    expect(all.bottles).toHaveLength(0);
    expect(all.medicines).toHaveLength(0);
  });

  it('persists settings such as language', async () => {
    await db.setSetting('language', 'gu');
    expect(await db.getSetting('language', 'en')).toBe('gu');
  });

  it('lists every position of a layout', () => {
    expect(allLocations(drawer(1))).toHaveLength(15);
  });
});

describe('CSV', () => {
  const meds = [med('M1', 'Arnica Montana', ['Arn', 'Leopard bane']), med('M2', 'નક્સ વોમિકા')];
  const bottles = [btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), btl('B2', 'M2', 2, 'S2', 'R1', 'P6', '1M', 10)];

  it('exports all required columns and round-trips', () => {
    const csv = inventoryToCsv(meds, bottles);
    const { rows, missingCols } = parseCsv(csv);
    expect(missingCols).toEqual([]);
    expect(Object.keys(rows[0])).toEqual([...CSV_COLUMNS]);
    expect(rows[0].alternative_names).toBe('Arn | Leopard bane');
    expect(rows[1].medicine_name).toBe('નક્સ વોમિકા');
    const plan = planImport(rows, meds, bottles, [1, 2, 3, 4].map(drawer), 'update');
    expect(plan.errors).toEqual([]);
    expect(plan.counts.unchanged).toBe(2);
  });

  const header = CSV_COLUMNS.join(',');
  const row = (o: Partial<Record<string, string>>) => CSV_COLUMNS.map((c) => o[c] ?? ({
    medicine_id: 'M9', bottle_id: 'B9', medicine_name: 'Belladonna', potency: '30', volume_ml: '30',
    drawer: '1', section_id: 'S1', row_id: 'R2', position_id: 'P1', status: 'available' } as Record<string, string>)[c] ?? '').join(',');
  const plan = (lines: string[], mode: 'skip' | 'update' = 'skip') =>
    planImport(parseCsv([header, ...lines].join('\n')).rows, meds, bottles, [1, 2, 3, 4].map(drawer), mode);
  const codes = (p: ReturnType<typeof plan>) => p.errors.flatMap((e) => e.msgs.map((m) => m.k));

  it('accepts a valid new row', () => {
    const p = plan([row({})]);
    expect(p.errors).toEqual([]);
    expect(p.counts.new).toBe(1);
  });
  it('detects duplicate bottle ids', () => expect(codes(plan([row({}), row({ position_id: 'P2' })]))).toContain('err_dupBottle'));
  it('detects invalid locations', () => expect(codes(plan([row({ position_id: 'P99' })]))).toContain('err_location'));
  it('detects a drawer outside 1-4', () => expect(codes(plan([row({ drawer: '7' })]))).toContain('err_number'));
  it('detects duplicate positions within the file', () => expect(codes(plan([row({}), row({ bottle_id: 'B10' })]))).toContain('err_dupPos'));
  it('detects a position held by an existing bottle', () => expect(codes(plan([row({ row_id: 'R1', position_id: 'P1' })]))).toContain('err_posTaken'));
  it('detects missing fields and bad numbers', () => {
    const c = codes(plan([row({ medicine_name: '' }), row({ bottle_id: 'B11', volume_ml: 'abc', position_id: 'P3' })]));
    expect(c).toContain('err_missing'); expect(c).toContain('err_number');
  });
  it('detects mismatched location code and unknown status', () => {
    const c = codes(plan([row({ location_code: 'D1-S1-R1-P4' }), row({ bottle_id: 'B12', position_id: 'P2', status: 'lost' })]));
    expect(c).toContain('err_locMismatch'); expect(c).toContain('err_status');
  });
  it('skips existing records in skip mode and updates them in update mode', () => {
    const changed = row({ medicine_id: 'M1', bottle_id: 'B1', medicine_name: 'Arnica Montana', row_id: 'R1', position_id: 'P1', potency: '200' });
    const skip = plan([changed], 'skip');
    expect(skip.counts.skipped).toBe(1); expect(skip.bottles).toHaveLength(0);
    const upd = plan([changed], 'update');
    expect(upd.counts.updated).toBe(1); expect(upd.bottles[0].potency).toBe('200');
  });
  it('import is applied atomically to IndexedDB', async () => {
    const p = plan([row({})]);
    await db.applyImport(p.meds, p.bottles, 'test');
    expect((await db.getAll()).bottles.map((b) => b.id)).toEqual(['B9']);
  });
});

describe('ZIP backup', () => {
  it('backs up everything and restores it exactly', async () => {
    await db.saveBottle(btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), med('M1', 'Arnica'), 'bottleAdded');
    const d1 = { ...drawer(1), coords: { 'D1-S1-R1-P1': { x: 0.2, y: 0.4 } }, markerSize: 0.05 };
    await db.savePhoto(d1, new Blob([new Uint8Array([255, 216, 255, 1, 2, 3])], { type: 'image/jpeg' }));
    await db.setSetting('language', 'gu');
    const dump = await db.dumpAll();

    // build the zip the same way createBackup does (without triggering a browser download)
    const zip = new JSZip();
    zip.file('inventory.csv', inventoryToCsv(dump.medicines, dump.bottles));
    for (const [n, v] of Object.entries({ medicines: dump.medicines, bottles: dump.bottles, drawers: dump.drawers, activity: dump.activity, settings: dump.settings }))
      zip.file(`${n}.json`, JSON.stringify(v));
    zip.file('photos/drawer-1.jpg', await dump.photos[0].blob.arrayBuffer());
    zip.file('manifest.json', JSON.stringify({ app: 'MediDrawer', createdAt: ts, photos: { 1: 'photos/drawer-1.jpg' } }));
    const file = new File([await zip.generateAsync({ type: 'uint8array' })], 'b.zip');

    await reset();
    expect((await db.getAll()).bottles).toHaveLength(0);
    const parsed = await readBackup(file);
    await db.replaceAll(parsed.dump);
    const after = await db.getAll();
    expect(after.bottles[0].locationCode).toBe('D1-S1-R1-P1');
    expect(after.drawers[0].coords['D1-S1-R1-P1']).toEqual({ x: 0.2, y: 0.4 });
    expect(after.drawers[0].markerSize).toBe(0.05);
    expect((await db.getPhoto(1))?.blob.size).toBe(6);
    expect(await db.getSetting('language', 'en')).toBe('gu');
  });

  it('rejects a backup with two bottles in one position', async () => {
    const zip = new JSZip();
    zip.file('manifest.json', JSON.stringify({ app: 'MediDrawer', createdAt: ts, photos: {} }));
    zip.file('medicines.json', JSON.stringify([med('M1', 'A')]));
    zip.file('bottles.json', JSON.stringify([btl('B1', 'M1', 1, 'S1', 'R1', 'P1'), btl('B2', 'M1', 1, 'S1', 'R1', 'P1')]));
    zip.file('drawers.json', '[]');
    await expect(readBackup(new File([await zip.generateAsync({ type: 'uint8array' })], 'x.zip'))).rejects.toThrow(/duplicate/);
  });

  it('rejects a non-MediDrawer zip', async () => {
    const zip = new JSZip(); zip.file('manifest.json', '{"app":"Other"}');
    await expect(readBackup(new File([await zip.generateAsync({ type: 'uint8array' })], 'x.zip'))).rejects.toThrow();
  });
});

describe('Translations', () => {
  it('Gujarati has every English key, non-empty', () => {
    for (const k of Object.keys(dictionaries.en)) expect(dictionaries.gu[k as keyof typeof dictionaries.en], k).toBeTruthy();
  });
  it('every activity type has a label', () => {
    for (const a of ['bottleAdded', 'bottleUpdated', 'bottleDeleted', 'layoutSaved', 'photoSaved', 'calibrationSaved', 'csvImported', 'csvExported', 'backupCreated', 'backupRestored'])
      expect(dictionaries.gu[`a_${a}` as keyof typeof dictionaries.en]).toBeTruthy();
  });
});
