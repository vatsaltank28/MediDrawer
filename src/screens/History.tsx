import { useEffect, useState } from 'react';
import { getActivity } from '../db';
import { useT, type TKey } from '../i18n';
import type { Activity } from '../types';

export default function History() {
  const { t, lang } = useT();
  const [items, setItems] = useState<Activity[] | null>(null);
  useEffect(() => { getActivity().then(setItems); }, []);
  if (!items) return <p>{t('loading')}</p>;
  if (!items.length) return <p className="text-xl">{t('historyEmpty')}</p>;
  const fmt = new Intl.DateTimeFormat(lang === 'gu' ? 'gu-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div>
      <h1 className="mb-4 text-3xl font-bold">{t('history')}</h1>
      <ul className="space-y-2">
        {items.map((a) => (
          <li key={a.id} className="rounded-xl border-2 border-gray-200 bg-white p-3">
            <div className="text-lg font-bold">{t(`a_${a.action}` as TKey)}</div>
            {a.detail && <div className="text-lg">{a.detail}</div>}
            <div className="text-base text-gray-600">{fmt.format(new Date(a.ts))}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
