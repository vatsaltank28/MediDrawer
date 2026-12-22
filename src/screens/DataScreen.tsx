import { useMemo, useState } from 'react';
import { useData } from '../store';
import { useT } from '../i18n';
import { Btn, Modal } from '../components/ui';
import { inventoryToCsv, parseCsv, planImport } from '../csv';
import { backupAndRecord, createBackup, download, readBackup, type ParsedBackup } from '../backup';
import { applyImport, logActivity, replaceAll, setSetting, now } from '../db';

export default function DataScreen({ lastBackup }: { lastBackup: string | null }) {
  const { medicines, bottles, drawers, refresh, toast } = useData();
  const { t, lang } = useT();
  const [busy, setBusy] = useState(false);
  const [csvRows, setCsvRows] = useState<Record<string, string>[] | null>(null);
  const [mode, setMode] = useState<'skip' | 'update'>('skip');
  const [restore, setRestore] = useState<ParsedBackup | null>(null);
  const fmt = (s: string) => new Intl.DateTimeFormat(lang === 'gu' ? 'gu-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s));
  const plan = useMemo(() => csvRows && planImport(csvRows, medicines, bottles, drawers, mode), [csvRows, medicines, bottles, drawers, mode]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const exportCsv = () => run(async () => {
    download(new Blob([inventoryToCsv(medicines, bottles)], { type: 'text/csv;charset=utf-8' }), `medidrawer-inventory-${now().slice(0, 10)}.csv`);
    await logActivity('csvExported', `${bottles.length} bottles`);
  });

  const fullBackup = () => run(async () => {
    try { await backupAndRecord(); await refresh(); toast({ kind: 'ok', text: t('saved') }); }
    catch { toast({ kind: 'err', text: t('saveFailed') }); }
  });

  const pickCsv = async (f?: File) => {
    if (!f) return;
    try {
      const { rows, missingCols } = parseCsv(await f.text());
      if (missingCols.length) { toast({ kind: 'err', text: `${t('fileError')} (${missingCols.join(', ')})` }); return; }
      setMode('skip'); setCsvRows(rows);
    } catch { toast({ kind: 'err', text: t('fileError') }); }
  };

  const doImport = () => run(async () => {
    if (!plan || plan.errors.length || !plan.bottles.length) return;
    try {
      await applyImport(plan.meds, plan.bottles, `+${plan.counts.new} ~${plan.counts.updated}`, plan.drawers);
      await refresh(); setCsvRows(null);
      toast({ kind: 'ok', text: t('importDone', { n: plan.bottles.length }) });
    } catch { toast({ kind: 'err', text: t('saveFailed') }); await refresh(); }
  });

  const pickZip = async (f?: File) => {
    if (!f) return;
    try { setRestore(await readBackup(f)); } catch { toast({ kind: 'err', text: t('fileError') }); }
  };

  const doRestore = () => run(async () => {
    if (!restore) return;
    try {
      await createBackup('medidrawer-SAFETY-before-restore'); // current data saved first
      await replaceAll(restore.dump);
      await setSetting('lastBackup', now());
      setRestore(null); await refresh();
      toast({ kind: 'ok', text: t('restoreDone') });
    } catch { toast({ kind: 'err', text: t('saveFailed') }); await refresh(); }
  });

  const pickerCls = 'flex min-h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-brand bg-white px-5 text-lg font-bold text-brand hover:bg-teal-50';

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">{t('data')}</h1>
      <div className="rounded-2xl border-2 border-amber-600 bg-amber-50 p-4 text-lg">
        <p className="font-bold">⚠ {t('backupReminder')}</p>
        <p className="mt-2">{t('lastBackup')}: <b>{lastBackup ? fmt(lastBackup) : t('never')}</b></p>
      </div>
      <Btn className="min-h-20 w-full text-xl" icon="💾" onClick={fullBackup} disabled={busy}>{t('exportZip')}</Btn>
      <label className={pickerCls}><span aria-hidden className="text-2xl">♻️</span>{t('restoreZip')}
        <input type="file" accept=".zip,application/zip" className="sr-only" onChange={(e) => { pickZip(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <hr className="border-gray-300" />
      <Btn variant="secondary" className="min-h-16 w-full" icon="📄" onClick={exportCsv} disabled={busy}>{t('exportCsv')}</Btn>
      <label className={pickerCls}><span aria-hidden className="text-2xl">📥</span>{t('importCsv')}
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { pickCsv(e.target.files?.[0]); e.target.value = ''; }} /></label>

      {plan && (
        <Modal title={t('importPreview')} onClose={() => setCsvRows(null)}>
          <div className="grid grid-cols-2 gap-2 text-lg sm:grid-cols-4">
            {[[t('newRecords'), plan.counts.new], [t('updatedRecords'), mode === 'update' ? plan.counts.updated : plan.counts.skipped], [t('unchangedRecords'), plan.counts.unchanged], [t('errorRecords'), plan.errors.length]].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-gray-100 p-3 text-center"><div className="text-3xl font-bold">{v}</div><div>{l}</div></div>
            ))}
          </div>
          <div className="mt-4">
            <div className="mb-2 text-lg font-bold">{t('existingMode')}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Btn variant={mode === 'skip' ? 'primary' : 'secondary'} onClick={() => setMode('skip')}>{t('skipExisting')}</Btn>
              <Btn variant={mode === 'update' ? 'primary' : 'secondary'} onClick={() => setMode('update')}>{t('updateExisting')}</Btn>
            </div>
          </div>
          {plan.errors.length > 0 && (
            <div className="mt-4 rounded-xl border-2 border-red-700 bg-red-50 p-3">
              <p className="mb-2 font-bold text-red-800">{t('importBlocked')}</p>
              <ul className="max-h-60 space-y-1 overflow-auto">
                {plan.errors.map((e, i) => <li key={i}><b>{t('rowN', { n: e.row })}:</b> {e.msgs.map((m) => t(m.k, m.v)).join('; ')}</li>)}
              </ul>
            </div>
          )}
          {!plan.errors.length && plan.layout.length > 0 && (
            <div className="mt-4 rounded-xl border-2 border-amber-600 bg-amber-50 p-3">
              <p className="mb-2 font-bold">{t('layoutWillGrow')}</p>
              <ul className="max-h-60 space-y-1 overflow-auto">
                {plan.layout.map((c) => <li key={c.row}><b>{c.row}</b>: {c.from ? t('rowExtended', { from: c.from, to: c.to }) : t('rowNew', { n: c.to })}</li>)}
              </ul>
            </div>
          )}
          <Btn className="mt-4 w-full" onClick={doImport} disabled={busy || plan.errors.length > 0 || !plan.bottles.length}>
            {plan.bottles.length ? `${t('importNow')} (${plan.bottles.length})` : t('nothingToImport')}
          </Btn>
        </Modal>
      )}

      {restore && (
        <Modal title={t('restorePreview')} onClose={() => setRestore(null)}>
          <p className="text-lg">{t('created')}: <b>{fmt(restore.createdAt)}</b></p>
          <p className="mt-2 text-lg">{t('backupContains')}: <b>{restore.dump.medicines.length}</b> {t('medicines')}, <b>{restore.dump.bottles.length}</b> {t('bottlesCount')}, <b>{restore.dump.photos.length}</b> {t('photos')}, <b>{restore.dump.activity.length}</b> {t('activities')}</p>
          <p className="mt-4 rounded-xl border-2 border-red-700 bg-red-50 p-3 text-lg font-bold text-red-800">⚠ {t('restoreWarn')}</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row-reverse">
            <Btn variant="danger" className="flex-1" onClick={doRestore} disabled={busy}>{t('restoreNow')}</Btn>
            <Btn variant="secondary" className="flex-1" onClick={() => setRestore(null)}>{t('cancel')}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
