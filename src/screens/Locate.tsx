import { fmtSize } from '../types';
import { useData, type Origin } from '../store';
import { useT } from '../i18n';
import { Btn, statusColor } from '../components/ui';
import { PhotoView, Schematic, usePhotoUrl } from '../components/DrawerView';

export default function Locate({ bottleId, from = 'home' }: { bottleId: string; from?: Origin }) {
  const { bottles, drawers, medById, go } = useData();
  const { t } = useT();
  const b = bottles.find((x) => x.id === bottleId);
  const drawer = drawers.find((d) => d.id === b?.drawer);
  const { url, loaded } = usePhotoUrl(b?.drawer ?? 0, drawer?.photoUpdatedAt);
  if (!b || !drawer) return <Btn onClick={() => go({ name: from })}>← {t('back')}</Btn>;
  const m = medById.get(b.medicineId);
  const marked = !!drawer.coords[b.locationCode];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Btn variant="secondary" onClick={() => go({ name: from })}>← {t('back')}</Btn>
        <Btn variant="secondary" icon="✎" onClick={() => go({ name: 'form', bottleId: b.id, from })}>{t('edit')}</Btn>
      </div>
      <div className="rounded-2xl border-2 border-gray-300 bg-white p-4">
        <h1 className="text-3xl font-bold">{m?.name}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-3 text-2xl font-bold">
          <span>{b.potency}</span><span>·</span><span>{fmtSize(b.volumeMl)}</span>
          <span className={`rounded-lg border-2 px-3 py-0.5 text-lg ${statusColor[b.status]}`}>{t(`st_${b.status}`)}</span>
        </div>
      </div>

      <div className="rounded-2xl bg-brand p-4 text-white">
        <div className="text-lg font-bold opacity-90">{t('whereIsIt')}</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[[t('drawer'), b.drawer], [t('section'), b.sectionId], [t('row'), b.rowId], [t('position'), b.positionId]].map(([l, v]) => (
            <div key={String(l)} className="rounded-xl bg-white/15 p-3 text-center">
              <div className="text-base">{l}</div><div className="text-4xl font-bold">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 text-center text-xl font-bold tracking-wider">{b.locationCode}</div>
      </div>

      {loaded && url && marked && <PhotoView drawer={drawer} url={url} highlight={[b.locationCode]} />}
      {loaded && url && !marked && <><p className="rounded-xl bg-amber-100 p-4 text-lg font-bold">{t('notCalibrated')}</p><PhotoView drawer={drawer} url={url} /></>}
      {loaded && !url && <p className="rounded-xl bg-amber-100 p-4 text-lg font-bold">{t('noPhoto')}</p>}
      <Schematic drawer={drawer} highlight={b.locationCode} />
      <div className="text-sm text-gray-600">{t('bottleId')}: {b.id} · {t('medicineId')}: {b.medicineId}</div>
    </div>
  );
}
