import { useEffect, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, Chips } from '../components/ui';
import { PhotoView, usePhotoUrl } from '../components/DrawerView';
import { saveDrawer, savePhoto } from '../db';
import { allLocations, locationCode, type Drawer, type Point } from '../types';

async function compress(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const max = 2400; const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.88));
}

export default function Drawers() {
  const { drawers } = useData();
  const { t } = useT();
  const [id, setId] = useState(1);
  const [tab, setTab] = useState<'layout' | 'photo'>('layout');
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">{t('setupDrawer')}</h1>
      <Chips options={[1, 2, 3, 4]} value={id} onChange={setId} render={(n) => t('drawerN', { n })} />
      <div className="grid grid-cols-2 gap-2">
        <Btn variant={tab === 'layout' ? 'primary' : 'secondary'} icon="▦" onClick={() => setTab('layout')}>{t('layout')}</Btn>
        <Btn variant={tab === 'photo' ? 'primary' : 'secondary'} icon="📷" onClick={() => setTab('photo')}>{t('photo')} / {t('calibrate')}</Btn>
      </div>
      {tab === 'layout' ? <LayoutEditor key={`l${id}`} drawer={drawers[id - 1]} /> : <PhotoCalib key={`p${id}`} drawer={drawers[id - 1]} />}
    </div>
  );
}

function Stepper({ value, min, onChange, label }: { value: number; min: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <Btn variant="secondary" className="w-14 px-0" onClick={() => onChange(Math.max(min, value - 1))} aria-label="−">−</Btn>
      <span className="w-12 text-center text-2xl font-bold">{value}</span>
      <Btn variant="secondary" className="w-14 px-0" onClick={() => onChange(Math.min(60, value + 1))} aria-label="+">＋</Btn>
    </div>
  );
}

function LayoutEditor({ drawer }: { drawer: Drawer }) {
  const { bottles, refresh, toast } = useData();
  const { t } = useT();
  const [draft, setDraft] = useState(drawer.sections);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(drawer.sections);

  async function save() {
    const valid = new Set(allLocations({ ...drawer, sections: draft }).map((l) => l.code));
    const orphans = bottles.filter((b) => b.drawer === drawer.id && !valid.has(b.locationCode));
    if (orphans.length) { toast({ kind: 'err', text: t('layoutLocked', { n: orphans.map((b) => b.locationCode).join(', ') }) }); return; }
    const coords = Object.fromEntries(Object.entries(drawer.coords).filter(([c]) => valid.has(c)));
    setBusy(true);
    try { await saveDrawer({ ...drawer, sections: draft, coords }); await refresh(); toast({ kind: 'ok', text: t('saved') }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); } finally { setBusy(false); }
  }

  const upd = (si: number, fn: (s: Drawer['sections'][number]) => Drawer['sections'][number]) => setDraft(draft.map((s, i) => (i === si ? fn(s) : s)));

  return (
    <div className="space-y-4">
      <p className="text-lg text-gray-700">▲ {t('section')} 1 = {t('frontOfDrawer')}</p>
      {draft.map((s, si) => (
        <div key={s.id} className="rounded-2xl border-2 border-gray-300 bg-white p-4">
          <div className="mb-3 text-2xl font-bold">{t('section')} {s.id}</div>
          {s.rows.map((r, ri) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 py-2">
              <span className="text-xl font-bold">{t('row')} {r.id}</span>
              <div className="flex items-center gap-2"><span className="text-base">{t('positionsInRow')}</span>
                <Stepper label={t('positionsInRow')} value={r.positions} min={1} onChange={(n) => upd(si, (x) => ({ ...x, rows: x.rows.map((y, j) => (j === ri ? { ...y, positions: n } : y)) }))} />
              </div>
            </div>
          ))}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn variant="secondary" icon="＋" onClick={() => upd(si, (x) => ({ ...x, rows: [...x.rows, { id: `R${x.rows.length + 1}`, positions: x.rows.at(-1)?.positions ?? 10 }] }))}>{t('addRow')}</Btn>
            {s.rows.length > 1 && <Btn variant="ghost" icon="−" onClick={() => upd(si, (x) => ({ ...x, rows: x.rows.slice(0, -1) }))}>{t('removeRow')} {s.rows.at(-1)!.id}</Btn>}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Btn variant="secondary" icon="＋" onClick={() => setDraft([...draft, { id: `S${draft.length + 1}`, rows: [{ id: 'R1', positions: 10 }] }])}>{t('addSection')}</Btn>
        {draft.length > 0 && <Btn variant="ghost" icon="−" onClick={() => setDraft(draft.slice(0, -1))}>{t('removeSection')} {draft.at(-1)!.id}</Btn>}
      </div>
      <Btn className="w-full" icon="✓" disabled={!dirty || busy} onClick={save}>{t('save')}</Btn>
    </div>
  );
}

function PhotoCalib({ drawer }: { drawer: Drawer }) {
  const { refresh, toast } = useData();
  const { t } = useT();
  const { url } = usePhotoUrl(drawer.id, drawer.photoUpdatedAt);
  const rows = drawer.sections.flatMap((s) => s.rows.map((r) => ({ s: s.id, r: r.id, n: r.positions, key: `${s.id}-${r.id}` })));
  const [rowKey, setRowKey] = useState(rows[0]?.key ?? '');
  const [mode, setMode] = useState<'row' | 'one'>('row');
  const [first, setFirst] = useState<Point | null>(null);
  const [pos, setPos] = useState(1);
  const [size, setSize] = useState(drawer.markerSize);
  const row = rows.find((x) => x.key === rowKey);
  useEffect(() => { setFirst(null); setPos(1); }, [rowKey, mode]);

  async function persist(next: Drawer, action = 'calibrationSaved') {
    try { await saveDrawer(next, action); await refresh(); toast({ kind: 'ok', text: t('saved') }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); }
  }

  async function onFile(f?: File) {
    if (!f) return;
    try { await savePhoto(drawer, await compress(f)); await refresh(); toast({ kind: 'ok', text: t('saved') }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); }
  }

  function tap(p: Point) {
    if (!row) return;
    const code = (i: number) => locationCode(drawer.id, row.s, row.r, `P${i}`);
    if (mode === 'one') { persist({ ...drawer, coords: { ...drawer.coords, [code(pos)]: p } }); return; }
    if (row.n === 1) { persist({ ...drawer, coords: { ...drawer.coords, [code(1)]: p } }); return; }
    if (!first) { setFirst(p); return; }
    const coords = { ...drawer.coords };
    for (let i = 1; i <= row.n; i++) {
      const k = (i - 1) / (row.n - 1);
      coords[code(i)] = { x: first.x + (p.x - first.x) * k, y: first.y + (p.y - first.y) * k };
    }
    setFirst(null);
    persist({ ...drawer, coords });
  }

  const rowCodes = row ? Array.from({ length: row.n }, (_, i) => locationCode(drawer.id, row.s, row.r, `P${i + 1}`)) : [];
  const instruction = !row ? '' : mode === 'one' ? t('tapOne', { code: rowCodes[pos - 1] }) : first ? t('tapLast', { row: `${row.s} ${row.r}` }) : t('tapFirst', { row: `${row.s} ${row.r}` });

  return (
    <div className="space-y-4">
      <label className="inline-flex min-h-14 cursor-pointer items-center gap-2 rounded-xl border-2 border-brand bg-brand px-5 text-lg font-bold text-white">
        <span aria-hidden className="text-2xl">📷</span>{url ? t('replacePhoto') : t('uploadPhoto')}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {!url ? <p className="text-lg">{t('needPhoto')}</p> : !rows.length ? <p className="rounded-xl bg-amber-50 p-4 text-lg">{t('noLayout')}</p> : (
        <>
          <p className="rounded-xl bg-teal-50 p-4 text-lg">{t('calibHelp')}</p>
          <div>
            <div className="mb-1 text-lg font-bold">{t('row')}</div>
            <Chips options={rows.map((r) => r.key)} value={rowKey} onChange={setRowKey}
              render={(k) => { const r = rows.find((x) => x.key === k)!; const done = Array.from({ length: r.n }, (_, i) => drawer.coords[locationCode(drawer.id, r.s, r.r, `P${i + 1}`)]).every(Boolean); return `${done ? '✓ ' : ''}${r.s} ${r.r}`; }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Btn variant={mode === 'row' ? 'primary' : 'secondary'} onClick={() => setMode('row')}>{t('markRow')}</Btn>
            <Btn variant={mode === 'one' ? 'primary' : 'secondary'} onClick={() => setMode('one')}>{t('markOne')}</Btn>
          </div>
          {mode === 'one' && row && <Chips options={Array.from({ length: row.n }, (_, i) => i + 1)} value={pos} onChange={setPos} render={(n) => `${drawer.coords[rowCodes[n - 1]] ? '✓' : ''}P${n}`} />}
          <div className="sticky top-16 z-10 rounded-xl bg-hl p-3 text-center text-xl font-bold text-black">👆 {instruction}</div>
          <PhotoView drawer={{ ...drawer, markerSize: size }} url={url} showAll highlight={mode === 'one' ? [rowCodes[pos - 1]] : rowCodes} onTap={tap} />
          {first && <p className="text-center text-lg font-bold">✓ P1</p>}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-lg font-bold">{t('markerSize')}</span>
            <input type="range" min={0.01} max={0.08} step={0.0025} value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-10 flex-1" />
            <Btn variant="secondary" disabled={size === drawer.markerSize} onClick={() => persist({ ...drawer, markerSize: size })}>{t('save')}</Btn>
          </div>
          {row && <Btn variant="ghost" onClick={() => { const c = { ...drawer.coords }; rowCodes.forEach((k) => delete c[k]); persist({ ...drawer, coords: c }); }}>{t('clearRow')}</Btn>}
        </>
      )}
    </div>
  );
}
