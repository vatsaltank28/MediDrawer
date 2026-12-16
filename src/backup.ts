import JSZip from 'jszip';
import { dumpAll, logActivity, setSetting, now, type FullDump } from './db';
import { inventoryToCsv } from './csv';

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const ext = (t: string) => (t.includes('png') ? 'png' : t.includes('webp') ? 'webp' : 'jpg');

export async function createBackup(filePrefix = 'medidrawer-backup') {
  const d = await dumpAll();
  const zip = new JSZip();
  zip.file('inventory.csv', inventoryToCsv(d.medicines, d.bottles));
  zip.file('medicines.json', JSON.stringify(d.medicines, null, 2));
  zip.file('bottles.json', JSON.stringify(d.bottles, null, 2));
  // layouts, honeycomb coordinates and calibration live on each drawer record
  zip.file('drawers.json', JSON.stringify(d.drawers, null, 2));
  zip.file('activity.json', JSON.stringify(d.activity, null, 2));
  zip.file('settings.json', JSON.stringify(d.settings, null, 2));
  const photoIndex: Record<string, string> = {};
  for (const p of d.photos) {
    const name = `photos/drawer-${p.drawerId}.${ext(p.blob.type)}`;
    photoIndex[p.drawerId] = name; zip.file(name, p.blob);
  }
  zip.file('manifest.json', JSON.stringify({ app: 'MediDrawer', format: 1, createdAt: now(), photos: photoIndex,
    counts: { medicines: d.medicines.length, bottles: d.bottles.length, photos: d.photos.length, activity: d.activity.length } }, null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  download(blob, `${filePrefix}-${stamp()}.zip`);
  return d;
}

export async function backupAndRecord() {
  await createBackup();
  await logActivity('backupCreated', '');
  await setSetting('lastBackup', now());
}

export interface ParsedBackup { dump: FullDump; createdAt: string }

export async function readBackup(file: File): Promise<ParsedBackup> {
  const zip = await JSZip.loadAsync(file);
  const json = async <T,>(n: string, fb?: T): Promise<T> => {
    const f = zip.file(n);
    if (!f) { if (fb !== undefined) return fb; throw new Error(`missing ${n}`); }
    return JSON.parse(await f.async('string'));
  };
  const manifest = await json<{ app: string; createdAt: string; photos: Record<string, string> }>('manifest.json');
  if (manifest.app !== 'MediDrawer') throw new Error('not a MediDrawer backup');
  const dump: FullDump = {
    medicines: await json('medicines.json'), bottles: await json('bottles.json'), drawers: await json('drawers.json'),
    activity: await json('activity.json', []), settings: await json('settings.json', []), photos: [],
  };
  for (const [id, name] of Object.entries(manifest.photos ?? {})) {
    const f = zip.file(name); if (!f) continue;
    const type = name.endsWith('png') ? 'image/png' : name.endsWith('webp') ? 'image/webp' : 'image/jpeg';
    dump.photos.push({ drawerId: Number(id), blob: new Blob([await f.async('arraybuffer')], { type }) });
  }
  // Integrity: one bottle per position, every bottle's medicine exists.
  const codes = new Set<string>(); const medIds = new Set(dump.medicines.map((m) => m.id));
  for (const b of dump.bottles) {
    if (codes.has(b.locationCode)) throw new Error(`duplicate position ${b.locationCode}`);
    if (!medIds.has(b.medicineId)) throw new Error(`missing medicine ${b.medicineId}`);
    codes.add(b.locationCode);
  }
  return { dump, createdAt: manifest.createdAt };
}
