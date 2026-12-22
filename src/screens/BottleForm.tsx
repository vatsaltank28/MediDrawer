import { useMemo, useRef, useState } from 'react';
import { useData, type Origin } from '../store';
import { useT } from '../i18n';
import { Btn, Chips, Confirm, Field, inputCls } from '../components/ui';
import { Schematic } from '../components/DrawerView';
import { deleteBottle, LocationTakenError, newId, now, saveBottle } from '../db';
import { BOTTLE_SIZES, BOTTLE_STATUSES, LOC_RE, POTENCIES, type Bottle, type BottleStatus, type Medicine } from '../types';

// New bottles keep going into the drawer used last, even after leaving the form or reloading.
const DRAWER_KEY = 'medidrawer.addDrawer';
const lastDrawer = () => { try { return Number(localStorage.getItem(DRAWER_KEY)); } catch { return 0; } };
const rememberDrawer = (n: number) => { try { localStorage.setItem(DRAWER_KEY, String(n)); } catch { /* only a convenience */ } };

export default function BottleForm({ bottleId, medicineId, from = 'home' }: { bottleId?: string; medicineId?: string; from?: Origin }) {
  const { bottles, medicines, drawers, medById, go, refresh, toast } = useData();
  const { t } = useT();
  const orig = bottles.find((b) => b.id === bottleId);
  const origMed = medById.get(orig?.medicineId ?? medicineId ?? '');

  const [name, setName] = useState(origMed?.name ?? '');
  const [alt, setAlt] = useState(origMed?.altNames.join(', ') ?? '');
  const [potency, setPotency] = useState(orig?.potency ?? '');
  const [vol, setVol] = useState(orig ? String(orig.volumeMl) : '');
  const [status, setStatus] = useState<BottleStatus | undefined>(orig?.status);
  const [drawerNo, setDrawerNo] = useState(() =>
    orig?.drawer ?? drawers.find((d) => d.id === lastDrawer() && d.sections.length)?.id ?? drawers.find((d) => d.sections.length)?.id ?? 1);
  const [code, setCode] = useState(orig?.locationCode ?? '');
  const [tried, setTried] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);

  const occupied = useMemo(() => new Map(bottles.filter((b) => b.id !== orig?.id).map((b) => [b.locationCode, b.id])), [bottles, orig]);
  const drawer = drawers.find((d) => d.id === drawerNo)!;

  const missing = [
    !name.trim() && t('medicineName'),
    !potency.trim() && t('potency'),
    !BOTTLE_SIZES.includes(vol) && t('volume'),
    !code.startsWith(`D${drawerNo}-`) && t('location'),
  ].filter((x): x is string => !!x);
  const err = (label: string) => (tried && missing.includes(label) ? t('missingOne', { f: label }) : undefined);

  async function submit() {
    setTried(true);
    if (missing.length) return;

    // Reuse the existing medicine if the name matches one (case-insensitive), so bottles group together.
    const match = medicines.find((m) => m.name.trim().toLowerCase() === name.trim().toLowerCase());
    const base: Medicine | undefined = match ?? (origMed && origMed.name.trim().toLowerCase() === name.trim().toLowerCase() ? origMed : undefined);
    const ts = now();
    const altNames = alt.split(',').map((x) => x.trim()).filter(Boolean);
    const med: Medicine = {
      id: base?.id ?? newId('MED'), name: name.trim(),
      // Leaving this blank on another bottle of a known medicine must not erase its other names.
      altNames: !orig && !altNames.length ? base?.altNames ?? [] : altNames,
      createdAt: base?.createdAt ?? ts, updatedAt: ts,
    };
    const [, , s, r, p] = LOC_RE.exec(code)!;
    const bottle: Bottle = {
      id: orig?.id ?? newId('BTL'), medicineId: med.id, potency: potency.trim(), volumeMl: /^\d+$/.test(vol) ? Number(vol) : vol,
      drawer: drawerNo, sectionId: s, rowId: r, positionId: p, locationCode: code, status: status ?? 'available',
      dateAdded: orig?.dateAdded ?? ts, lastUpdated: ts,
    };
    setBusy(true);
    try {
      await saveBottle(bottle, med, orig ? 'bottleUpdated' : 'bottleAdded');
      await refresh();
      if (orig) {
        toast({ kind: 'ok', text: t('saved') });
        go({ name: 'locate', bottleId: bottle.id, from });
      } else {
        // Ready for the next bottle, still on the same drawer.
        rememberDrawer(drawerNo);
        toast({ kind: 'ok', text: `${t('saved')} ${med.name} · ${code}` });
        setName(''); setAlt(''); setPotency(''); setVol(''); setStatus(undefined); setCode(''); setTried(false);
        window.scrollTo(0, 0); nameRef.current?.focus();
      }
    } catch (err) {
      toast({ kind: 'err', text: err instanceof LocationTakenError ? t('locationTaken', { code: err.code }) : t('saveFailed') });
      await refresh();
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!orig) return;
    setAskDelete(false); setBusy(true);
    try { await deleteBottle(orig, origMed?.name ?? ''); await refresh(); toast({ kind: 'ok', text: t('deleted') }); go({ name: from }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Btn variant="secondary" onClick={() => go(orig ? { name: 'locate', bottleId: orig.id, from } : { name: from })}>← {t('back')}</Btn>
        <h1 className="text-2xl font-bold">{orig ? t('editBottle') : t('addBottle')}</h1>
      </div>
      <Field label={t('medicineName')} error={err(t('medicineName'))}>
        <input ref={nameRef} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} list="med-names" autoComplete="off" />
        <datalist id="med-names">{medicines.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      </Field>
      <Field label={t('altNames')}><input className={inputCls} value={alt} onChange={(e) => setAlt(e.target.value)} /></Field>
      <Field group label={t('potency')} error={err(t('potency'))}>
        <Chips options={POTENCIES} value={potency} onChange={setPotency} />
        <input aria-label={t('potency')} className={`${inputCls} mt-2`} value={potency} onChange={(e) => setPotency(e.target.value)} />
      </Field>
      <Field group label={t('volume')} error={err(t('volume'))}>
        <Chips options={BOTTLE_SIZES} value={vol} onChange={setVol} render={(v) => (/^\d+$/.test(v) ? `${v} ML` : v.toUpperCase())} />
      </Field>
      <Field group label={t('status')}>
        <Chips options={BOTTLE_STATUSES} value={status} onChange={setStatus} render={(s) => t(`st_${s}`)} />
      </Field>
      <div>
        <div className="mb-1 text-lg font-bold">{t('pickLocation')}</div>
        <Chips options={[1, 2, 3, 4]} value={drawerNo} onChange={(n) => { setDrawerNo(n); if (!orig) rememberDrawer(n); if (!code.startsWith(`D${n}-`)) setCode(''); }} render={(n) => t('drawerN', { n })} />
        <div className="mt-3"><Schematic drawer={drawer} highlight={code} occupied={occupied} onPick={setCode} /></div>
        <div className="mt-2 text-xl font-bold">{t('location')}: {code || '—'}</div>
        {err(t('location')) && <div className="font-bold text-red-700">{err(t('location'))}</div>}
      </div>
      {tried && missing.length > 0 && (
        <p role="alert" className="rounded-xl border-2 border-red-700 bg-red-50 p-4 text-xl font-bold text-red-800">⚠ {t('missingList', { f: missing.join(', ') })}</p>
      )}
      <Btn className="w-full" icon="✓" onClick={submit} disabled={busy}>{t('save')}</Btn>
      {orig && <Btn className="w-full" variant="danger" icon="🗑" onClick={() => setAskDelete(true)} disabled={busy}>{t('delete')}</Btn>}
      {askDelete && <Confirm danger message={t('confirmDelete')} onYes={remove} onNo={() => setAskDelete(false)} />}
    </div>
  );
}
