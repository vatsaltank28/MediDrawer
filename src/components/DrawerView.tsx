import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { getPhoto } from '../db';
import { locationCode, type Drawer, type Point } from '../types';
import { useT } from '../i18n';

export function usePhotoUrl(drawerId: number, version?: string) {
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let u: string | null = null; let live = true;
    setLoaded(false);
    getPhoto(drawerId).then((p) => {
      if (!live) return;
      if (p) { u = URL.createObjectURL(p.blob); setUrl(u); } else setUrl(null);
      setLoaded(true);
    });
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [drawerId, version]);
  return { url, loaded };
}

/** Drawer photograph with calibrated markers. Coordinates are 0..1 relative to the image. */
export function PhotoView({ drawer, url, highlight, onTap, showAll, dim }: {
  drawer: Drawer; url: string; highlight?: string[]; onTap?: (p: Point) => void; showAll?: boolean; dim?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const click = (e: MouseEvent) => {
    if (!onTap || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    onTap({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  const size = `${drawer.markerSize * 200}%`; // diameter relative to width
  const hl = new Set(highlight ?? []);
  const entries = Object.entries(drawer.coords).filter(([c]) => showAll || hl.has(c));
  return (
    <div ref={ref} onClick={click} className={`relative w-full select-none overflow-hidden rounded-xl border-4 border-brand bg-black ${onTap ? 'cursor-crosshair' : ''}`}>
      <img src={url} alt="" draggable={false} className={`block w-full ${dim ? 'opacity-60' : ''}`} />
      {hl.size > 0 && entries.some(([c]) => hl.has(c)) && <div className="pointer-events-none absolute inset-0 bg-black/45" />}
      {entries.map(([code, p]) => {
        const on = hl.has(code);
        return (
          <div key={code} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: size, aspectRatio: '1' }}>
            {on && <div className="pulse-ring absolute inset-0 rounded-full border-[5px] border-hl" />}
            <div className={`absolute inset-0 rounded-full ${on ? 'border-[5px] border-hl shadow-[0_0_0_4px_#000,0_0_24px_8px_#ffd400] bg-hl/25' : 'border-2 border-white/90 bg-cyan-400/30'}`} />
          </div>
        );
      })}
    </div>
  );
}

/** Schematic map derived only from the saved layout: front of drawer at the bottom. */
export function Schematic({ drawer, highlight, occupied, onPick, compact, pickOccupied, onHover }: {
  drawer: Drawer; highlight?: string; occupied?: Map<string, string>; onPick?: (code: string, el: HTMLElement) => void; compact?: boolean;
  /** Make the filled positions clickable instead of the free ones. */
  pickOccupied?: boolean; onHover?: (code: string | null, el?: HTMLElement) => void;
}) {
  const { t } = useT();
  if (!drawer.sections.length) return <p className="rounded-xl bg-amber-50 p-4 text-lg">{t('noLayout')}</p>;
  const sections = [...drawer.sections].reverse(); // back of drawer on top
  return (
    <div className="space-y-3 rounded-xl border-2 border-gray-400 bg-white p-3">
      {sections.map((s) => (
        <div key={s.id} className="rounded-lg border-2 border-dashed border-gray-400 p-2">
          <div className="mb-1 font-bold text-gray-700">{t('section')} {s.id}</div>
          {[...s.rows].reverse().map((r, ri) => (
            <div key={r.id} className={`flex items-center gap-1 ${ri % 2 ? 'pl-5' : ''}`}>
              <span className="w-10 shrink-0 text-sm font-bold text-gray-600">{r.id}</span>
              <div className="flex flex-wrap gap-1 py-0.5">
                {Array.from({ length: r.positions }, (_, i) => {
                  const code = locationCode(drawer.id, s.id, r.id, `P${i + 1}`);
                  const isHl = code === highlight; const holder = occupied?.get(code);
                  const disabled = !!onPick && (pickOccupied ? !holder : !!holder && !isHl);
                  return (
                    <button key={code} type="button" disabled={!onPick || disabled} onClick={(e) => onPick?.(code, e.currentTarget)} title={onHover && holder ? undefined : code}
                      aria-label={`${code}${holder ? ' ' + (pickOccupied ? holder : t('occupied')) : ''}`}
                      onPointerEnter={(e) => { if (holder && e.pointerType === 'mouse') onHover?.(code, e.currentTarget); }}
                      onPointerLeave={(e) => { if (e.pointerType === 'mouse') onHover?.(null); }}
                      onFocus={(e) => { if (holder && e.currentTarget.matches(':focus-visible')) onHover?.(code, e.currentTarget); }}
                      onBlur={() => onHover?.(null)}
                      className={`${compact ? 'h-8 w-8 text-xs' : 'h-11 w-11 text-sm'} rounded-full border-2 font-bold
                        ${isHl ? 'border-black bg-hl text-black ring-4 ring-black' : holder ? 'border-gray-600 bg-gray-500 text-white' : 'border-gray-500 bg-white text-gray-700'}
                        ${onPick && !disabled ? (pickOccupied ? 'hover:bg-brand' : 'hover:bg-teal-100') : ''}`}>
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="rounded-lg bg-brand py-2 text-center font-bold text-white">▼ {t('frontOfDrawer')}</div>
    </div>
  );
}
