import React from 'react';

export const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
const FLOW = STAGES.slice(0, 5);

export const Button = ({ variant = 'primary', className = '', ...p }) => {
  const styles = {
    primary: 'bg-teal text-white hover:bg-teal-dark',
    ghost: 'border border-rule bg-white text-ink hover:bg-fog',
    danger: 'border border-rule bg-white text-danger hover:bg-red-50',
    amber: 'bg-amber text-ink hover:brightness-95',
  }[variant];
  return <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`} />;
};

export const Field = ({ label, children }) => (
  <label className="block text-sm">
    <span className="mb-1 block font-medium text-steel">{label}</span>
    {children}
  </label>
);
export const inputCls = 'w-full rounded-md border border-rule bg-white px-3 py-2 text-sm placeholder:text-steel/60';

export const Banner = ({ kind = 'error', children, onClose }) => {
  if (!children) return null;
  const c = { error: 'border-danger/30 bg-red-50 text-danger', success: 'border-teal/30 bg-teal/10 text-teal-dark', info: 'border-rule bg-white text-steel' }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm ${c}`}>
      <span>{children}</span>
      {onClose && <button onClick={onClose} aria-label="Dismiss" className="font-medium">×</button>}
    </div>
  );
};

export const Spinner = ({ label = 'Loading…' }) => (
  <p className="flex items-center gap-2 py-6 text-sm text-steel" role="status">
    <span className="size-4 animate-spin rounded-full border-2 border-rule border-t-teal" /> {label}
  </p>
);

export const Empty = ({ title, hint, children }) => (
  <div className="rounded-md border border-dashed border-rule bg-white/60 px-6 py-10 text-center">
    <p className="font-medium">{title}</p>
    {hint && <p className="mx-auto mt-1 max-w-md text-sm text-steel">{hint}</p>}
    {children && <div className="mt-4">{children}</div>}
  </div>
);

export const PageHead = ({ title, sub, children }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {sub && <p className="mt-0.5 max-w-xl text-sm text-steel">{sub}</p>}
    </div>
    <div className="flex gap-2">{children}</div>
  </div>
);

// The pipeline at a glance: filled dots = stages reached. Rejected is shown as its own state.
export function StageTrack({ stage, proposed }) {
  if (stage === 'rejected') return <span className="text-sm font-medium text-danger">Rejected</span>;
  const at = FLOW.indexOf(stage);
  const to = proposed ? FLOW.indexOf(proposed) : -1;
  return (
    <div className="flex items-center gap-2" title={`Stage: ${stage}`}>
      <div className="flex items-center" aria-hidden="true">
        {FLOW.map((s, i) => (
          <React.Fragment key={s}>
            {i > 0 && <span className={`h-0.5 w-3 ${i <= at ? 'bg-teal' : i <= to ? 'bg-amber' : 'bg-rule'}`} />}
            <span className={`size-2.5 rounded-full ${i <= at ? 'bg-teal' : i <= to ? 'bg-amber' : 'border border-rule bg-white'}`} />
          </React.Fragment>
        ))}
      </div>
      <span className="text-sm capitalize">{stage}</span>
    </div>
  );
}
