import { useMemo, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, Chips, Field, inputCls, statusColor } from '../components/ui';
import { fmtSize, type Bottle } from '../types';
import { findBottles, groupBySection, isFiltered, NO_FILTERS, potencyOptions, sizeOptions, SORT_KEYS, withPlace, withSearch, type Filters, type SortKey } from '../search';

// Kept while the app is open, so coming back from a bottle does not lose the search.
let remembered: Filters = NO_FILTERS;

export default function Search() {
  const { medicines, bottles, drawers, medById, go } = useData();
  const { t } = useT();
  const [f, setF] = useState(remembered);
  // undefined = first section open, null = all closed. Only one can be open.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const update = (next: Filters) => { remembered = next; setF(next); setOpen(undefined); };

  const needSetup = drawers.every((d) => !d.sections.length);
  const filtered = isFiltered(f);
  const potencies = useMemo(() => potencyOptions(bottles), [bottles]);
  const sizes = useMemo(() => sizeOptions(bottles), [bottles]);
  const list = useMemo(() => findBottles(bottles, medById, f), [bottles, medById, f]);
  const groups = useMemo(() => (f.sort === 'location' ? groupBySection(list) : []), [list, f.sort]);
  const openKey = open === undefined ? groups[0]?.key : open;
  const sections = drawers.find((d) => d.id === f.drawer)?.sections ?? [];

  const item = (b: Bottle) => <BottleItem key={b.id} b={b} showAdded={f.sort === 'addedAsc' || f.sort === 'addedDesc'} />;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {needSetup && (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-teal-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xl font-semibold">{t('welcome')}</p>
          <Btn icon="🗄️" onClick={() => go({ name: 'drawers' })}>{t('goSetup')}</Btn>
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <h1 className="text-2xl font-bold">{t('searchTitle')}</h1>
          <p className="text-base text-gray-600">{t('searchAllHint')}</p>
        </div>
        <Field label={t('medicineName')}>
          <input autoFocus type="search" value={f.q} onChange={(e) => update(withSearch(f, { q: e.target.value }))} placeholder={t('searchPlaceholder')}
            list="search-names" autoComplete="off" autoCorrect="off" spellCheck={false} className={inputCls} />
          <datalist id="search-names">{medicines.map((m) => <option key={m.id} value={m.name} />)}</datalist>
        </Field>
        <Field group label={t('potency')}>
          <Chips options={['', ...potencies]} value={f.potency} onChange={(potency) => update(withSearch(f, { potency }))} render={(p) => p || t('all')} />
        </Field>
        <Field group label={t('volume')}>
          <Chips options={['', ...sizes]} value={f.size} onChange={(size) => update(withSearch(f, { size }))} render={(s) => (s ? fmtSize(s) : t('all'))} />
        </Field>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-gray-200 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold sm:text-2xl">{t('inventory')}</h2>
              <p className="text-base text-gray-600" aria-live="polite">{t('showing', { n: list.length })}</p>
            </div>
            <Btn variant="secondary" className="shrink-0 px-3" disabled={!filtered} onClick={() => update({ ...NO_FILTERS, sort: f.sort })}>{t('clearFilter')}</Btn>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('sortBy')}>
              <select className={inputCls} value={f.sort} onChange={(e) => update({ ...f, sort: e.target.value as SortKey })}>
                {SORT_KEYS.map((k) => <option key={k} value={k}>{t(`sort_${k}`)}</option>)}
              </select>
            </Field>
            <Field label={t('drawer')}>
              <select className={inputCls} value={f.drawer} onChange={(e) => update(withPlace(f, Number(e.target.value)))}>
                <option value={0}>{t('allDrawers')}</option>
                {drawers.map((d) => <option key={d.id} value={d.id}>{t('drawerN', { n: d.id })}</option>)}
              </select>
            </Field>
            <Field label={t('section')}>
              <select className={`${inputCls} disabled:opacity-50`} value={f.section} disabled={!f.drawer} onChange={(e) => update(withPlace(f, f.drawer, e.target.value))}>
                <option value="">{f.drawer ? t('allSections') : t('chooseDrawerFirst')}</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{t('section')} {s.id}</option>)}
              </select>
            </Field>
          </div>
        </div>

        {filtered && !list.length && <p className="p-5 text-xl font-semibold">{t('noMatch')}</p>}

        {f.sort !== 'location' ? <ul className="divide-y divide-gray-200">{list.map(item)}</ul> : (
          <div className="divide-y divide-gray-200">
            {groups.map((g) => {
              const on = g.key === openKey;
              return (
                <div key={g.key}>
                  <button onClick={() => setOpen(on ? null : g.key)} aria-expanded={on}
                    className={`flex min-h-16 w-full items-center justify-between gap-3 px-4 text-left text-xl font-bold ${on ? 'bg-brand text-white' : 'hover:bg-teal-50'}`}>
                    <span><span aria-hidden>{on ? '▾' : '▸'}</span> {t('filterSection', { d: g.drawer, s: g.section })}</span>
                    <span className="text-lg">{g.count} {t('btl')}</span>
                  </button>
                  {on && g.rows.map((r) => (
                    <div key={r.row}>
                      <h3 className="border-y border-gray-200 bg-gray-100 px-4 py-2 text-lg font-bold text-gray-700">{t('row')} {r.row}</h3>
                      <ul className="divide-y divide-gray-200">{r.bottles.map(item)}</ul>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        <div className="border-t border-gray-200 p-4 sm:hidden">
          <Btn icon="＋" className="w-full" onClick={() => go({ name: 'form', from: 'search' })} disabled={needSetup}>{t('addBottle')}</Btn>
        </div>
      </section>
    </div>
  );
}

function BottleItem({ b, showAdded }: { b: Bottle; showAdded: boolean }) {
  const { medById, go } = useData();
  const { t } = useT();
  const m = medById.get(b.medicineId);
  const locate = () => go({ name: 'locate', bottleId: b.id, from: 'search' });
  return (
    <li className="flex flex-col gap-3 p-3 hover:bg-teal-50/50 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
      <button onClick={locate} className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-gray-200 bg-gray-50 text-center">
          <span className="text-[11px] font-bold uppercase text-gray-500">{t('potency')}</span>
          <span className="-mt-2 font-mono text-xl font-bold">{b.potency}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-xl font-bold leading-tight">{m?.name}</span>
            {m?.altNames[0] && <span className="rounded-md bg-gray-100 px-2 text-base text-gray-700">{m.altNames[0]}</span>}
            <span className="text-lg text-gray-700">· {fmtSize(b.volumeMl)}</span>
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-brand/30 bg-teal-50 px-2 py-0.5 text-base font-bold text-brand">🗄 {t('drawerN', { n: b.drawer })} · {b.sectionId} · {b.rowId} · {b.positionId}</span>
            {b.status !== 'available' && <span className={`rounded-lg border px-2 py-0.5 text-base font-bold ${statusColor[b.status]}`}>{t(`st_${b.status}`)}</span>}
            {showAdded && <span className="text-base text-gray-600">{t('added')}: {fmtDate(b.dateAdded)}</span>}
          </span>
        </span>
      </button>
      <div className="flex gap-2">
        <Btn className="flex-1 sm:flex-none" onClick={locate} icon="📍">{t('locate')}</Btn>
        <Btn variant="secondary" onClick={() => go({ name: 'form', bottleId: b.id, from: 'search' })} aria-label={t('edit')}>✎</Btn>
      </div>
    </li>
  );
}

const fmtDate = (s: string) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
