import { fmtSize } from '../types';
import { useMemo, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, statusColor } from '../components/ui';
import type { Bottle } from '../types';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
// Q / mother tincture first, then 6, 30, 200, then 1M, 10M, 50M, CM
const potencyRank = (p: string) => {
  const s = p.trim().toUpperCase();
  if (s === 'Q' || s === 'MT' || s === 'Ø') return -1;
  if (s === 'CM') return 100000;
  const m = /^(\d+(?:\.\d+)?)\s*(M)?/.exec(s);
  return m ? Number(m[1]) * (m[2] ? 1000 : 1) : 1e9;
};
const byPotency = (a: string, b: string) => potencyRank(a) - potencyRank(b) || a.localeCompare(b);

export default function Home() {
  const { medicines, bottles, drawers, medById, go } = useData();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [potency, setPotency] = useState<string | null>(null);
  const [sec, setSec] = useState<{ d: number; s: string } | null>(null);
  const needSetup = drawers.every((d) => !d.sections.length);

  const filtered = !!(q.trim() || potency || sec);
  const potencies = useMemo(() => [...new Set(bottles.map((b) => b.potency))].sort(byPotency), [bottles]);

  const list = useMemo(() => {
    const nq = norm(q);
    const score = (b: Bottle) => {
      if (!nq) return 1;
      const m = medById.get(b.medicineId);
      if (!m) return 0;
      // "arnica 200" style: last word can be a potency
      let best = 0;
      for (const n of [m.name, ...m.altNames].map(norm))
        best = Math.max(best, n === nq ? 4 : n.startsWith(nq) ? 3 : n.includes(nq) ? 2 : 0);
      if (!best && nq.endsWith(norm(b.potency))) {
        const rest = nq.slice(0, -norm(b.potency).length);
        if (rest && [m.name, ...m.altNames].map(norm).some((n) => n.startsWith(rest))) best = 3;
      }
      return best;
    };
    return bottles
      .filter((b) => (!potency || b.potency === potency) && (!sec || (b.drawer === sec.d && b.sectionId === sec.s)))
      .map((b) => ({ b, sc: score(b) }))
      .filter((x) => x.sc > 0)
      .sort((x, y) => y.sc - x.sc || (medById.get(x.b.medicineId)?.name ?? '').localeCompare(medById.get(y.b.medicineId)?.name ?? '') || byPotency(x.b.potency, y.b.potency))
      .map((x) => x.b);
  }, [q, potency, sec, bottles, medById]);

  
  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {needSetup && (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-teal-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xl font-semibold">{t('welcome')}</p>
          <Btn icon="🗄️" onClick={() => go({ name: 'drawers' })}>{t('goSetup')}</Btn>
        </div>
      )}

      {/* Search card */}
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl sm:text-3xl text-gray-400">🔍</span>
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchPlaceholder')} aria-label={t('searchPlaceholder')}
            autoComplete="off" autoCorrect="off" spellCheck={false}
            className="w-full rounded-xl border-2 border-gray-300 bg-white py-4 pl-14 pr-4 text-xl sm:py-5 sm:pl-16 sm:text-2xl font-semibold placeholder:font-normal placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20" />
        </div>
        {potencies.length > 0 && (
          <div className="mt-3">
            <div className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">{t('potencyFilter')}</div>
            <div className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
            {[null, ...potencies].map((p) => (
              <button key={p ?? 'all'} onClick={() => setPotency(p)} aria-pressed={potency === p}
                className={`min-h-14 rounded-xl border-2 px-2 text-lg font-bold sm:min-w-16 sm:px-4 ${potency === p ? 'border-brand bg-brand text-white' : 'border-gray-200 bg-gray-50 text-gray-800 hover:border-brand'}`}>
                {p ?? t('all')}
              </button>
            ))}
            </div>
          </div>
        )}
      </section>

      {/* Drawer map */}
      {!needSetup && (
        <div className={filtered && !sec ? 'order-last' : ''}>
        <section>
          <h2 className="mb-1 text-2xl font-bold">▦ {t('drawerMap')}</h2>
          <p className="mb-3 text-base text-gray-600">{t('drawerMapHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {drawers.map((d) => {
              const inD = bottles.filter((b) => b.drawer === d.id);
              return (
                <div key={d.id} className={`rounded-2xl border bg-white p-3 shadow-sm sm:p-4 ${sec?.d === d.id ? 'border-brand ring-2 ring-brand/30' : 'border-gray-200'}`}>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-lg font-bold sm:text-xl">{t('drawerN', { n: d.id })}</span>
                    <span className="rounded-lg bg-gray-100 px-2 py-0.5 font-mono text-sm font-bold sm:text-base text-gray-700">{inD.length} {t('btl')}</span>
                  </div>
                  {d.sections.length ? (
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {d.sections.map((s) => {
                        const n = inD.filter((b) => b.sectionId === s.id).length;
                        const cap = s.rows.reduce((a, r) => a + r.positions, 0);
                        const on = sec?.d === d.id && sec.s === s.id;
                        return (
                          <button key={s.id} onClick={() => setSec(on ? null : { d: d.id, s: s.id })} aria-pressed={on}
                            className={`min-h-16 min-w-0 rounded-xl border-2 p-1 text-center sm:min-h-20 sm:p-2 ${on ? 'border-brand bg-brand text-white' : 'border-gray-200 bg-gray-50 hover:border-brand'}`}>
                                                        <div className="text-xl font-bold sm:text-2xl">{s.id}</div>
                            <div className={`font-mono text-sm ${on ? 'text-white/90' : 'text-gray-500'}`}>{n}/{cap}</div>
                          </button>
                        );
                      })}
                    </div>
                  ) : <p className="text-base text-gray-500">{t('noLayout')}</p>}
                </div>
              );
            })}
          </div>
        </section>
        </div>
      )}

      {/* Inventory */}
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-gray-200 p-3 sm:p-4">
          <div>
            <h2 className="text-xl font-bold sm:text-2xl">{t('inventory')}</h2>
            <p className="text-base text-gray-600">{t('showing', { n: list.length })}{sec ? ` · ${t('filterSection', { d: sec.d, s: sec.s })}` : ''}</p>
          </div>
          {filtered && <Btn variant="secondary" className="shrink-0 px-3" onClick={() => { setQ(''); setPotency(null); setSec(null); }}>✕ {t('clearFilter')}</Btn>}
        </div>
        {filtered && !list.length && <p className="p-5 text-xl font-semibold">{t('noResults')}</p>}
        <ul className="divide-y divide-gray-200">
          {list.slice(0, 200).map((b) => {
            const m = medById.get(b.medicineId);
            return (
              <li key={b.id} className="flex flex-col gap-3 p-3 hover:bg-teal-50/50 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
                <button onClick={() => go({ name: 'locate', bottleId: b.id })} className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4">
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
                    <span className="mt-1 flex flex-wrap gap-2">
                      <span className="rounded-lg border border-brand/30 bg-teal-50 px-2 py-0.5 text-base font-bold text-brand">🗄 {t('drawerN', { n: b.drawer })} · {b.sectionId} · {b.rowId} · {b.positionId}</span>
                      {b.status !== 'available' && <span className={`rounded-lg border px-2 py-0.5 text-base font-bold ${statusColor[b.status]}`}>{t(`st_${b.status}`)}</span>}
                    </span>
                  </span>
                </button>
                <div className="flex gap-2">
                  <Btn className="flex-1 sm:flex-none" onClick={() => go({ name: 'locate', bottleId: b.id })} icon="📍">{t('locate')}</Btn>
                  <Btn variant="secondary" onClick={() => go({ name: 'form', bottleId: b.id })} aria-label={t('edit')}>✎</Btn>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-gray-200 p-4 sm:hidden">
          <Btn icon="＋" className="w-full" onClick={() => go({ name: 'form' })} disabled={needSetup}>{t('addBottle')}</Btn>
        </div>
      </section>
    </div>
  );
}
