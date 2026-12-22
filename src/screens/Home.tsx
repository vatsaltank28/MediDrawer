import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, statusColor } from '../components/ui';
import { Schematic } from '../components/DrawerView';
import { fmtSize } from '../types';

interface Tip { code: string; left: number; top: number; above: boolean }

/** Preview of all four drawers. Hover, keyboard focus or a first tap shows the bottle; a click opens it. */
export default function Home() {
  const { bottles, drawers, medById, go } = useData();
  const { t } = useT();
  const [tip, setTip] = useState<Tip | null>(null);
  const touch = useRef(false);
  const byCode = useMemo(() => new Map(bottles.map((b) => [b.locationCode, b])), [bottles]);
  const occupied = useMemo(() => new Map(bottles.map((b) => [b.locationCode, medById.get(b.medicineId)?.name ?? b.id])), [bottles, medById]);

  useEffect(() => {
    const hide = () => setTip(null);
    window.addEventListener('scroll', hide, { passive: true });
    return () => window.removeEventListener('scroll', hide);
  }, []);

  const show = (code: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const half = Math.min(170, window.innerWidth / 2 - 8);
    const above = r.top > window.innerHeight / 2;
    setTip({ code, above, top: above ? r.top - 8 : r.bottom + 8, left: Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8) });
  };
  const pick = (code: string, el: HTMLElement) => {
    const b = byCode.get(code);
    if (!b) return;
    if (touch.current && tip?.code !== code) show(code, el);
    else go({ name: 'locate', bottleId: b.id, from: 'home' });
  };

  const b = tip && byCode.get(tip.code);
  const m = b && medById.get(b.medicineId);

  return (
    <div className="space-y-5" onPointerDown={(e) => { touch.current = e.pointerType !== 'mouse'; }} onKeyDown={() => { touch.current = false; }}>
      {drawers.every((d) => !d.sections.length) && (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-teal-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xl font-semibold">{t('welcome')}</p>
          <Btn icon="🗄️" onClick={() => go({ name: 'drawers' })}>{t('goSetup')}</Btn>
        </div>
      )}
      <div>
        <h1 className="text-2xl font-bold">{t('previewTitle')}</h1>
        <p className="text-base text-gray-600">{t('previewHint')}</p>
      </div>
      <Btn icon="＋" className="w-full sm:hidden" onClick={() => go({ name: 'form' })}>{t('addBottle')}</Btn>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {drawers.map((d) => {
          const cap = d.sections.reduce((a, s) => a + s.rows.reduce((x, r) => x + r.positions, 0), 0);
          return (
            <section key={d.id} aria-label={t('drawerN', { n: d.id })} className="min-w-0">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xl font-bold">{t('drawerN', { n: d.id })}</h2>
                <span className="font-mono text-base font-bold text-gray-700">{bottles.filter((x) => x.drawer === d.id).length}/{cap} {t('btl')}</span>
              </div>
              <Schematic compact drawer={d} occupied={occupied} onPick={pick} pickOccupied onHover={(code, el) => (code && el ? show(code, el) : setTip(null))} />
            </section>
          );
        })}
      </div>
      {tip && b && (
        <div role="tooltip" className="pointer-events-none fixed z-50 w-[340px] max-w-[calc(100vw-16px)] rounded-xl border-2 border-brand bg-white p-3 shadow-xl"
          style={{ left: tip.left, top: tip.top, transform: `translate(-50%, ${tip.above ? '-100%' : '0'})` }}>
          <div className="text-xl font-bold leading-tight">{m?.name}</div>
          {!!m?.altNames.length && <div className="text-base text-gray-600">{m.altNames.join(', ')}</div>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-base">
            <dt className="text-gray-600">{t('potency')}</dt><dd className="font-bold">{b.potency}</dd>
            <dt className="text-gray-600">{t('volume')}</dt><dd className="font-bold">{fmtSize(b.volumeMl)}</dd>
            <dt className="text-gray-600">{t('location')}</dt><dd className="font-bold">{b.locationCode}</dd>
          </dl>
          <span className={`mt-2 inline-block rounded-lg border px-2 text-base font-bold ${statusColor[b.status]}`}>{t(`st_${b.status}`)}</span>
        </div>
      )}
    </div>
  );
}
