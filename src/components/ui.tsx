import { useEffect, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { useT } from '../i18n';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const styles: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-2 border-brand',
  secondary: 'bg-white text-ink border-gray-300 hover:border-brand hover:text-brand',
  danger: 'bg-red-700 text-white border-red-700 hover:bg-red-800',
  ghost: 'bg-transparent text-brand border-transparent hover:bg-teal-50',
};

export function Btn({ variant = 'primary', className = '', icon, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode }) {
  return (
    <button {...p} className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-5 text-lg font-semibold shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles[variant]} ${className}`}>
      {icon && <span aria-hidden className="text-2xl leading-none">{icon}</span>}
      {children}
    </button>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { t } = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center" role="dialog" aria-modal aria-label={title}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-2xl font-bold">{title}</h2>
          <Btn variant="ghost" onClick={onClose} aria-label={t('close')} className="min-h-12 px-3">✕</Btn>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ message, onYes, onNo, danger }: { message: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  const { t } = useT();
  return (
    <Modal title={message} onClose={onNo}>
      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <Btn variant={danger ? 'danger' : 'primary'} onClick={onYes} className="flex-1">{t('confirm')}</Btn>
        <Btn variant="secondary" onClick={onNo} className="flex-1">{t('cancel')}</Btn>
      </div>
    </Modal>
  );
}

export type ToastMsg = { text: string; kind: 'ok' | 'err' } | null;
export function Toast({ msg, onDone }: { msg: ToastMsg; onDone: () => void }) {
  useEffect(() => { if (msg) { const h = setTimeout(onDone, msg.kind === 'err' ? 7000 : 3000); return () => clearTimeout(h); } }, [msg, onDone]);
  if (!msg) return null;
  return (
    <div role="status" aria-live="polite" onClick={onDone}
      className={`fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-xl rounded-xl px-5 py-4 text-center text-xl font-bold text-white shadow-xl ${msg.kind === 'ok' ? 'bg-green-800' : 'bg-red-700'}`}>
      {msg.kind === 'ok' ? '✓ ' : '⚠ '}{msg.text}
    </div>
  );
}

/** Use `group` around buttons: a <label> would pass clicks on its text to the first button. */
export function Field({ label, error, children, group }: { label: string; error?: string; children: ReactNode; group?: boolean }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="block" {...(group ? { role: 'group', 'aria-label': label } : {})}>
      <span className="mb-1 block text-lg font-bold">{label}</span>
      {children}
      {error && <span className="mt-1 block font-bold text-red-700">{error}</span>}
    </Tag>
  );
}

export const inputCls = 'w-full min-h-14 rounded-xl border-2 border-gray-500 bg-white px-4 text-xl focus:border-brand';

export function Chips<T extends string | number>({ options, value, onChange, render }: { options: T[]; value: T | undefined; onChange: (v: T) => void; render?: (v: T) => ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o)} type="button" onClick={() => onChange(o)} aria-pressed={value === o}
          className={`min-h-14 min-w-16 rounded-xl border-2 px-4 text-lg font-bold ${value === o ? 'border-brand bg-brand text-white' : 'border-gray-400 bg-white text-ink'}`}>
          {render ? render(o) : o}
        </button>
      ))}
    </div>
  );
}

export const statusColor = { available: 'bg-green-100 text-green-900 border-green-700', low: 'bg-amber-100 text-amber-900 border-amber-700', empty: 'bg-gray-200 text-gray-700 border-gray-500' };
