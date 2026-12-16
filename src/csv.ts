import Papa from 'papaparse';
import { BOTTLE_STATUSES, LOC_RE, drawerHasLocation, locationCode, type Bottle, type BottleStatus, type Drawer, type Medicine } from './types';
import type { TKey } from './i18n';
import { now } from './db';

export const CSV_COLUMNS = [
  'medicine_id', 'bottle_id', 'medicine_name', 'alternative_names', 'potency', 'volume_ml',
  'drawer', 'section_id', 'row_id', 'position_id', 'location_code', 'status', 'date_added', 'last_updated',
] as const;

export function inventoryToCsv(meds: Medicine[], bottles: Bottle[]) {
  const byId = new Map(meds.map((m) => [m.id, m]));
  const rows = [...bottles]
    .sort((a, b) => a.locationCode.localeCompare(b.locationCode, undefined, { numeric: true }))
    .map((b) => {
      const m = byId.get(b.medicineId);
      return [b.medicineId, b.id, m?.name ?? '', (m?.altNames ?? []).join(' | '), b.potency, b.volumeMl,
        b.drawer, b.sectionId, b.rowId, b.positionId, b.locationCode, b.status, b.dateAdded, b.lastUpdated];
    });
  // BOM so Excel opens Gujarati text correctly
  return '﻿' + Papa.unparse({ fields: [...CSV_COLUMNS], data: rows });
}

export interface RowError { row: number; msgs: { k: TKey; v?: Record<string, string> }[] }
export interface ImportPlan {
  errors: RowError[];
  meds: Medicine[]; bottles: Bottle[];
  counts: { new: number; updated: number; unchanged: number; skipped: number };
}

type Raw = Record<string, string>;

export function parseCsv(text: string): { rows: Raw[]; missingCols: string[] } {
  const res = Papa.parse<Raw>(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim().toLowerCase() });
  const fields = res.meta.fields ?? [];
  return { rows: res.data, missingCols: CSV_COLUMNS.filter((c) => !['alternative_names', 'date_added', 'last_updated', 'status', 'location_code'].includes(c) && !fields.includes(c)) };
}

const sameBottle = (a: Bottle, b: Bottle) =>
  a.medicineId === b.medicineId && a.potency === b.potency && a.volumeMl === b.volumeMl && a.locationCode === b.locationCode && a.status === b.status;

export function planImport(rows: Raw[], meds: Medicine[], bottles: Bottle[], drawers: Drawer[], mode: 'skip' | 'update'): ImportPlan {
  const errors: RowError[] = [];
  const existingB = new Map(bottles.map((b) => [b.id, b]));
  const existingM = new Map(meds.map((m) => [m.id, m]));
  const seenIds = new Set<string>();
  const seenPos = new Map<string, string>();
  const fileMedNames = new Map<string, string>();
  const outB: Bottle[] = []; const outM = new Map<string, Medicine>();
  const counts = { new: 0, updated: 0, unchanged: 0, skipped: 0 };
  const ts = now();

  rows.forEach((r, i) => {
    const rowNo = i + 2; // header is row 1
    const msgs: RowError['msgs'] = [];
    const g = (k: string) => (r[k] ?? '').trim();
    for (const f of ['medicine_id', 'bottle_id', 'medicine_name', 'potency', 'volume_ml', 'drawer', 'section_id', 'row_id', 'position_id'])
      if (!g(f)) msgs.push({ k: 'err_missing', v: { f } });
    const rawVol = g('volume_ml').toLowerCase(); const vol: number | string = /^\d+(\.\d+)?$/.test(rawVol) ? Number(rawVol) : rawVol; const dr = Number(g('drawer'));
    if (rawVol && !(typeof vol === 'number' ? vol > 0 : ['red', 'blue'].includes(vol))) msgs.push({ k: 'err_number', v: { f: 'volume_ml' } });
    if (g('drawer') && !(Number.isInteger(dr) && dr >= 1 && dr <= 4)) msgs.push({ k: 'err_number', v: { f: 'drawer' } });
    const status = (g('status') || 'available').toLowerCase() as BottleStatus;
    if (!BOTTLE_STATUSES.includes(status)) msgs.push({ k: 'err_status' });
    const id = g('bottle_id');
    if (id) { if (seenIds.has(id)) msgs.push({ k: 'err_dupBottle' }); seenIds.add(id); }
    const medId = g('medicine_id'); const name = g('medicine_name');
    if (medId && name) {
      const prev = fileMedNames.get(medId);
      if (prev && prev !== name) msgs.push({ k: 'err_medConflict' });
      fileMedNames.set(medId, name);
    }
    const code = msgs.length ? '' : locationCode(dr, g('section_id').toUpperCase(), g('row_id').toUpperCase(), g('position_id').toUpperCase());
    if (code) {
      if (g('location_code') && g('location_code').toUpperCase() !== code) msgs.push({ k: 'err_locMismatch' });
      const m = LOC_RE.exec(code);
      const drawer = drawers.find((d) => d.id === dr);
      if (!m || !drawer || !drawerHasLocation(drawer, m[2], m[3], m[4])) msgs.push({ k: 'err_location' });
      const other = seenPos.get(code);
      if (other) msgs.push({ k: 'err_dupPos' }); else seenPos.set(code, id);
    }
    if (msgs.length) { errors.push({ row: rowNo, msgs }); return; }

    const old = existingB.get(id);
    const [, , s, rw, p] = LOC_RE.exec(code)!;
    const b: Bottle = {
      id, medicineId: medId, potency: g('potency'), volumeMl: vol, drawer: dr, sectionId: s, rowId: rw, positionId: p,
      locationCode: code, status, dateAdded: old?.dateAdded ?? (g('date_added') || ts), lastUpdated: ts,
    };
    if (old) {
      if (sameBottle(old, b)) { counts.unchanged++; return; }
      if (mode === 'skip') { counts.skipped++; return; }
      counts.updated++;
    } else counts.new++;
    outB.push(b);
    const em = existingM.get(medId);
    const alt = g('alternative_names').split('|').map((x) => x.trim()).filter(Boolean);
    if (!em || mode === 'update') outM.set(medId, { id: medId, name, altNames: alt.length ? alt : em?.altNames ?? [], createdAt: em?.createdAt ?? ts, updatedAt: ts });
    else outM.set(medId, em);
  });

  // Final occupancy check against what will be in the database after the import.
  const final = new Map(bottles.map((b) => [b.id, b]));
  for (const b of outB) final.set(b.id, b);
  const holder = new Map<string, string>();
  for (const b of final.values()) {
    const h = holder.get(b.locationCode);
    if (h && h !== b.id) {
      const culprit = outB.find((x) => x.id === b.id) ? b.id : h;
      const other = culprit === b.id ? h : b.id;
      const rowNo = rows.findIndex((r) => (r.bottle_id ?? '').trim() === culprit) + 2;
      errors.push({ row: rowNo, msgs: [{ k: 'err_posTaken', v: { id: other } }] });
    } else holder.set(b.locationCode, b.id);
  }
  errors.sort((a, b) => a.row - b.row);
  return { errors, meds: [...outM.values()], bottles: outB, counts };
}
