import { useMemo, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, Chips, Confirm, Field, inputCls } from '../components/ui';
import { Schematic } from '../components/DrawerView';
import { deleteBottle, LocationTakenError, newId, now, saveBottle } from '../db';
import { BOTTLE_STATUSES, LOC_RE, type Bottle, type BottleStatus, type Medicine } from '../types';

const POTENCIES = ['Q', '6', '30', '200', '1M', '10M'];
const VOLUMES = [10, 15, 30, 100, 450];

export default function BottleForm({ bottleId, medicineId }: { bottleId?: string; medicineId?: string }) {
  const { bottles, medicines, drawers, medById, go, refresh, toast } = useData();
  const { t } = useT();
  const orig = bottles.find((b) => b.id === bottleId);
  const origMed = medById.get(orig?.medicineId ?? medicineId ?? '');

  const [name, setName] = useState(origMed?.name ?? '');
  const [alt, setAlt] = useState(origMed?.altNames.join(', ') ?? '');
  const [potency, setPotency] = useState(orig?.potency ?? '');
  const [vol, setVol] = useState(orig ? String(orig.volumeMl) : '');
  const [status, setStatus] = useState<BottleStatus>(orig?.status ?? 'available');
  const [drawerNo, setDrawerNo] = useState(orig?.drawer ?? drawers.find((d) => d.sections.length)?.id ?? 1);
  const [code, setCode] = useState(orig?.locationCode ?? '');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);

  const occupied = useMemo(() => new Map(bottles.filter((b) => b.id !== orig?.id).map((b) => [b.locationCode, b.id])), [bottles, orig]);
  const drawer = drawers.find((d) => d.id === drawerNo)!;

  async function submit() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = t('required');
    if (!potency.trim()) e.potency = t('required');
    if (!(Number(vol) > 0)) e.vol = t('invalidNumber');
    if (!code || !code.startsWith(`D${drawerNo}-`)) e.code = t('required');
    setErrs(e); if (Object.keys(e).length) return;

    // Reuse the existing medicine if the name matches one (case-insensitive), so bottles group together.
    const match = medicines.find((m) => m.name.trim().toLowerCase() === name.trim().toLowerCase());
    const base: Medicine | undefined = match ?? (origMed && origMed.name.trim().toLowerCase() === name.trim().toLowerCase() ? origMed : undefined);
    const ts = now();
    const med: Medicine = {
      id: base?.id ?? newId('MED'), name: name.trim(),
      altNames: alt.split(',').map((x) => x.trim()).filter(Boolean),
      createdAt: base?.createdAt ?? ts, updatedAt: ts,
    };
    const [, , s, r, p] = LOC_RE.exec(code)!;
    const bottle: Bottle = {
      id: orig?.id ?? newId('BTL'), medicineId: med.id, potency: potency.trim(), volumeMl: Number(vol),
      drawer: drawerNo, sectionId: s, rowId: r, positionId: p, locationCode: code, status,
      dateAdded: orig?.dateAdded ?? ts, lastUpdated: ts,
    };
    setBusy(true);
    try {
      await saveBottle(bottle, med, orig ? 'bottleUpdated' : 'bottleAdded');
      await refresh();
      toast({ kind: 'ok', text: t('saved') });
      go({ name: 'locate', bottleId: bottle.id });
    } catch (err) {
      toast({ kind: 'err', text: err instanceof LocationTakenError ? t('locationTaken', { code: err.code }) : t('saveFailed') });
      await refresh();
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!orig) return;
    setAskDelete(false); setBusy(true);
    try { await deleteBottle(orig, origMed?.name ?? ''); await refresh(); toast({ kind: 'ok', text: t('deleted') }); go({ name: 'home' }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Btn variant="secondary" onClick={() => go(orig ? { name: 'locate', bottleId: orig.id } : { name: 'home' })}>← {t('back')}</Btn>
        <h1 className="text-2xl font-bold">{orig ? t('editBottle') : t('addBottle')}</h1>
      </div>
      <Field label={t('medicineName')} error={errs.name}>
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} list="med-names" autoComplete="off" />
        <datalist id="med-names">{medicines.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      </Field>
      <Field label={t('altNames')}><input className={inputCls} value={alt} onChange={(e) => setAlt(e.target.value)} /></Field>
      <Field label={t('potency')} error={errs.potency}>
        <Chips options={POTENCIES} value={potency} onChange={setPotency} />
        <input className={`${inputCls} mt-2`} value={potency} onChange={(e) => setPotency(e.target.value)} />
      </Field>
      <Field label={t('volume')} error={errs.vol}>
        <Chips options={VOLUMES.map(String)} value={vol} onChange={setVol} />
        <input className={`${inputCls} mt-2`} inputMode="decimal" value={vol} onChange={(e) => setVol(e.target.value)} />
      </Field>
      <Field label={t('status')}>
        <Chips options={BOTTLE_STATUSES} value={status} onChange={setStatus} render={(s) => t(`st_${s}`)} />
      </Field>
      <div>
        <div className="mb-1 text-lg font-bold">{t('pickLocation')}</div>
        <Chips options={[1, 2, 3, 4]} value={drawerNo} onChange={(n) => { setDrawerNo(n); if (!code.startsWith(`D${n}-`)) setCode(''); }} render={(n) => t('drawerN', { n })} />
        <div className="mt-3"><Schematic drawer={drawer} highlight={code} occupied={occupied} onPick={setCode} /></div>
        <div className="mt-2 text-xl font-bold">{t('location')}: {code || '—'}</div>
        {errs.code && <div className="font-bold text-red-700">{errs.code}</div>}
      </div>
      <Btn className="w-full" icon="✓" onClick={submit} disabled={busy}>{t('save')}</Btn>
      {orig && <Btn className="w-full" variant="danger" icon="🗑" onClick={() => setAskDelete(true)} disabled={busy}>{t('delete')}</Btn>}
      {askDelete && <Confirm danger message={t('confirmDelete')} onYes={remove} onNo={() => setAskDelete(false)} />}
    </div>
  );
}
