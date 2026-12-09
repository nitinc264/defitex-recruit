import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Banner, Button, Empty, Field, PageHead, STAGES, Spinner, StageTrack, inputCls } from '../ui.jsx';

const blank = { name: '', email: '', skills: '', experienceYears: '', noticePeriodDays: '', stage: 'applied', job: '' };

export default function Candidates({ canEdit }) {
  const [list, setList] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [filters, setFilters] = useState({ q: '', stage: '', job: '' });
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    api.get(`/candidates${qs ? `?${qs}` : ''}`).then(setList).catch((e) => { setError(e.message); setList([]); });
  }, [filters]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/jobs').then(setJobs).catch(() => {}); }, []);

  const flash = (m) => { setNotice(m); setError(''); };

  async function save(e) {
    e.preventDefault(); setError('');
    try {
      form._id ? await api.put(`/candidates/${form._id}`, form) : await api.post('/candidates', form);
      flash(form._id ? 'Candidate updated.' : 'Candidate added.'); setForm(null); load();
    } catch (err) { setError(err.message); }
  }
  async function moveStage(c, stage) {
    try { await api.put(`/candidates/${c._id}`, { stage }); flash(`${c.name} moved to ${stage}.`); load(); } catch (err) { setError(err.message); }
  }
  async function remove(c) {
    if (!window.confirm(`Delete ${c.name}?`)) return;
    try { await api.del(`/candidates/${c._id}`); flash('Candidate deleted.'); load(); } catch (err) { setError(err.message); }
  }
  const edit = (c) => setForm({ ...c, skills: c.skills.join(', '), job: c.job?._id || '', experienceYears: c.experienceYears ?? '', noticePeriodDays: c.noticePeriodDays ?? '' });

  return (
    <section>
      <PageHead title="Candidates" sub="Move people through hiring stages. Empty experience or notice period means the value is unknown.">
        {canEdit && <Button onClick={() => setForm({ ...blank })}>Add candidate</Button>}
      </PageHead>
      <div className="mb-4 space-y-2"><Banner onClose={() => setError('')}>{error}</Banner><Banner kind="success" onClose={() => setNotice('')}>{notice}</Banner></div>

      {form && (
        <form onSubmit={save} className="mb-6 grid gap-4 rounded-md border border-rule bg-white p-4 sm:grid-cols-2">
          <Field label="Name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Email"><input className={inputCls} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
          <div className="sm:col-span-2"><Field label="Skills (comma separated)"><input className={inputCls} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} placeholder="Python, SQL" /></Field></div>
          <Field label="Experience (years)"><input className={inputCls} type="number" min="0" max="50" step="0.5" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} /></Field>
          <Field label="Notice period (days)"><input className={inputCls} type="number" min="0" max="365" value={form.noticePeriodDays} onChange={(e) => setForm({ ...form, noticePeriodDays: e.target.value })} /></Field>
          <Field label="Job">
            <select className={inputCls} value={form.job} onChange={(e) => setForm({ ...form, job: e.target.value })}>
              <option value="">Unassigned</option>{jobs.map((j) => <option key={j._id} value={j._id}>{j.title}</option>)}
            </select>
          </Field>
          <Field label="Stage"><select className={inputCls} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <div className="flex gap-2 sm:col-span-2"><Button>{form._id ? 'Save changes' : 'Add candidate'}</Button><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button></div>
        </form>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <input aria-label="Search" className={inputCls} placeholder="Search name, email or skill" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <select aria-label="Filter by stage" className={inputCls} value={filters.stage} onChange={(e) => setFilters({ ...filters, stage: e.target.value })}>
          <option value="">All stages</option>{STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="Filter by job" className={inputCls} value={filters.job} onChange={(e) => setFilters({ ...filters, job: e.target.value })}>
          <option value="">All jobs</option>{jobs.map((j) => <option key={j._id} value={j._id}>{j.title}</option>)}
        </select>
      </div>

      {!list ? <Spinner /> : list.length === 0 ? (
        <Empty title="No candidates found" hint="Add one, import a CSV, or clear the filters." />
      ) : (
        <ul className="divide-y divide-rule rounded-md border border-rule bg-white">
          {list.map((c) => (
            <li key={c._id} className="grid gap-2 px-4 py-3 md:grid-cols-[1.4fr_1.2fr_auto] md:items-center">
              <div className="min-w-0">
                <p className="truncate font-medium">{c.name}</p>
                <p className="truncate text-sm text-steel">{c.email}</p>
                <p className="mt-0.5 text-sm">{c.skills.join(', ') || <span className="text-steel">No skills listed</span>}</p>
              </div>
              <div className="space-y-1.5">
                <StageTrack stage={c.stage} />
                <p className="text-sm text-steel">
                  {c.job?.title || 'Unassigned'} · {c.experienceYears ?? '?'} yrs · notice {c.noticePeriodDays ?? '?'} d
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <select aria-label={`Stage for ${c.name}`} className="rounded-md border border-rule bg-white px-2 py-1.5 text-sm" value={c.stage} onChange={(e) => moveStage(c, e.target.value)}>
                    {STAGES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <Button variant="ghost" onClick={() => edit(c)}>Edit</Button>
                  <Button variant="danger" onClick={() => remove(c)}>Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
