import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAll, getSetting, setSetting } from './db';
import { LangCtx, makeT } from './i18n';
import { DataCtx, type Route } from './store';
import type { Bottle, Drawer, Lang, Medicine } from './types';
import { Toast, type ToastMsg } from './components/ui';
import Home from './screens/Home';
import Search from './screens/Search';
import Locate from './screens/Locate';
import BottleForm from './screens/BottleForm';
import Drawers from './screens/Drawers';
import DataScreen from './screens/DataScreen';
import History from './screens/History';

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [state, setState] = useState<{ medicines: Medicine[]; bottles: Bottle[]; drawers: Drawer[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [toastMsg, setToast] = useState<ToastMsg>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const t = useMemo(() => makeT(lang), [lang]);

  const refresh = useCallback(async () => {
    setState(await getAll());
    setLastBackup(await getSetting<string | null>('lastBackup', null));
  }, []);
  useEffect(() => {
    getSetting<Lang>('language', 'en').then(setLang).then(refresh).catch(() => setFailed(true));
  }, [refresh]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const go = useCallback((r: Route) => { setRoute(r); window.scrollTo(0, 0); }, []);
  const toggleLang = async () => {
    const next: Lang = lang === 'en' ? 'gu' : 'en';
    setLang(next);
    try { await setSetting('language', next); } catch { /* language still changes for this session */ }
  };

  const data = useMemo(() => state && {
    ...state, refresh, go, toast: setToast, medById: new Map(state.medicines.map((m) => [m.id, m])),
  }, [state, refresh, go]);

  const overdue = !lastBackup || Date.now() - Date.parse(lastBackup) > 7 * 864e5;
  const hasData = !!state?.bottles.length;

  const nav: { r: Route['name']; icon: string; label: string }[] = [
    { r: 'home', icon: '🏠', label: t('home') }, { r: 'search', icon: '🔍', label: t('search') }, { r: 'drawers', icon: '🗄️', label: t('drawers') },
    { r: 'data', icon: '💾', label: t('data') }, { r: 'history', icon: '🕘', label: t('history') },
  ];

  const activeTab = route.name === 'locate' || route.name === 'form' ? route.from ?? 'home' : route.name;

  return (
    <LangCtx.Provider value={{ lang, t }}>
      <div className="min-h-screen pb-28 md:pb-10">
        <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-2 sm:px-4 sm:py-3">
            <button onClick={() => go({ name: 'home' })} className="flex min-w-0 items-center gap-2 text-left sm:gap-3">
              <span aria-hidden className="grid h-10 w-10 shrink-0 sm:h-11 sm:w-11 place-items-center rounded-xl bg-brand text-2xl text-white shadow">💊</span>
              <span className="min-w-0">
                <span className="block truncate text-xl font-bold leading-tight sm:text-2xl">{t('appName')}</span>
                <span className="hidden text-sm text-gray-600 sm:block">{t('tagline')}</span>
              </span>
            </button>
            {state && (
              <div className="hidden items-center gap-2 xl:flex">
                <Stat label={t('statBottles')} value={state.bottles.length} />
                <Stat label={t('statMedicines')} value={state.medicines.length} />
                <Stat label={t('statReorder')} value={state.bottles.filter((b) => b.status !== 'available').length} warn />
              </div>
            )}
            <div className="flex items-center gap-2">
              <button onClick={toggleLang} aria-label={t('languageLabel')}
                className={`min-h-12 shrink-0 whitespace-nowrap rounded-xl border-2 border-gray-300 bg-white px-3 text-lg font-semibold sm:px-4 hover:border-brand ${lang === 'en' ? 'gu' : ''}`}>
                <span aria-hidden className="hidden sm:inline">🌐 </span>{t('language')}
              </button>
              {state && <button onClick={() => go({ name: 'form' })} className="hidden min-h-12 whitespace-nowrap rounded-xl bg-brand px-5 text-lg font-bold text-white shadow hover:bg-brand-2 sm:block">＋ {t('addBottle')}</button>}
            </div>
          </div>
          <nav className="mx-auto hidden max-w-6xl gap-1 px-4 md:flex">
            {nav.map((n) => {
              const active = activeTab === n.r;
              return (
                <button key={n.r} onClick={() => go({ name: n.r } as Route)} aria-current={active ? 'page' : undefined}
                  className={`min-h-12 border-b-4 px-5 text-lg font-semibold ${active ? 'border-brand text-brand' : 'border-transparent text-gray-600 hover:text-ink'}`}>
                  <span aria-hidden>{n.icon}</span> {n.label}
                </button>
              );
            })}
          </nav>
        </header>

        {hasData && overdue && route.name !== 'data' && (
          <button onClick={() => go({ name: 'data' })} className="block w-full bg-amber-100 text-base sm:text-lg border-b border-amber-300 px-3 py-2 sm:py-3 text-center text-lg font-bold text-black">
            ⚠ {t('backupOverdue')}
          </button>
        )}

        <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-6">
          {failed ? <p className="rounded-xl bg-red-100 p-5 text-xl font-bold text-red-900">{t('dbError')}</p>
            : !data ? <p className="text-xl">{t('loading')}</p>
            : (
              <DataCtx.Provider value={data}>
                {route.name === 'home' && <Home />}
                {route.name === 'search' && <Search />}
                {route.name === 'locate' && <Locate bottleId={route.bottleId} from={route.from} />}
                {route.name === 'form' && <BottleForm key={route.bottleId ?? 'new'} bottleId={route.bottleId} medicineId={route.medicineId} from={route.from} />}
                {route.name === 'drawers' && <Drawers />}
                {route.name === 'data' && <DataScreen lastBackup={lastBackup} />}
                {route.name === 'history' && <History />}
              </DataCtx.Provider>
            )}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-gray-200 bg-white md:hidden">
          <div className="mx-auto grid max-w-4xl grid-cols-5 pb-[env(safe-area-inset-bottom)]">
            {nav.map((n) => {
              const active = activeTab === n.r;
              return (
                <button key={n.r} onClick={() => go({ name: n.r } as Route)} aria-current={active ? 'page' : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center text-sm font-bold sm:text-base ${active ? 'bg-teal-50 text-brand' : 'text-gray-700'}`}>
                  <span aria-hidden className="text-2xl">{n.icon}</span>{n.label}
                </button>
              );
            })}
          </div>
        </nav>
        <Toast msg={toastMsg} onDone={() => setToast(null)} />
      </div>
    </LangCtx.Provider>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <span className={`whitespace-nowrap rounded-xl border px-4 py-2 text-base ${warn && value ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-gray-200 bg-gray-50 text-gray-700'}`}>
      {warn && value ? '⚠ ' : ''}{label}: <b className="text-lg text-brand">{value}</b>
    </span>
  );
}
