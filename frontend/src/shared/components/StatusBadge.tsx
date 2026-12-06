import type { ReactNode } from 'react';

interface BadgeProps {
  variant?: 'emerald' | 'slate' | 'amber' | 'rose' | 'sky';
  children: ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<BadgeProps['variant']>, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  slate: 'bg-slate-100 text-slate-700 ring-1 ring-slate-500/20',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
  rose: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20',
  sky: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20',
};

export function StatusBadge({ variant = 'slate', children }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${VARIANT_CLASSES[variant]}`}
    >
      {children}
    </span>
  );
}
