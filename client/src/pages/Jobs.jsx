import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Banner, Button, Empty, Field, PageHead, Spinner, inputCls } from '../ui.jsx';

const blank = { title: '', department: '', location: '', status: 'open', requiredSkills: '', description: '' };

export default function Jobs({ canEdit }) {
  const [jobs, setJobs] = useState(null);
  const [form, setForm] = useState(null); // null = closed
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => api.get('/jobs').then(setJobs).catch((e) => { setError(e.message); setJobs([]); }), []);
  useEffect(() => { load(); }, [load]);

  async function save(e) {
    e.preventDefault(); setError('');
    try {
      const body = { ...form, requiredSkills: form.requiredSkills };
      form._id ? await api.put(`/jobs/${form._id}`, body) : await api.post('/jobs', body);
      setNotice(form._id ? 'Job updated.' : 'Job created.'); setForm(null); load();
    } catch (err) { setError(err.message); }
  }
  async function remove(j) {
    if (!window.confirm(`Delete "${j.title}"? Its candidates stay but become unassigned.`)) return;
    try { await api.del(`/jobs/${j._id}`); setNotice('Job deleted.'); load(); } catch (err) { setError(err.message); }
  }

  return (
    <section>
      <PageHead title="Jobs" sub="Open and closed positions. Candidates are linked to a job.">
        {canEdit && <Button onClick={() => setForm({ ...blank })}>Add job</Button>}
      </PageHead>
      <div className="mb-4 space-y-2"><Banner onClose={() => setError('')}>{error}</Banner><Banner kind="success" onClose={() => setNotice('')}>{notice}</Banner></div>

      {form && (
        <form onSubmit={save} className="mb-6 grid gap-4 rounded-md border border-rule bg-white p-4 sm:grid-cols-2">
          <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label="Status">
            <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>open</option><option>closed</option></select>
          </Field>
          <Field label="Department"><input className={inputCls} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
          <Field label="Location"><input className={inputCls} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Required skills (comma separated)"><input className={inputCls} value={form.requiredSkills} onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })} placeholder="Node.js, MongoDB" /></Field></div>
          <div className="sm:col-span-2"><Field label="Description"><textarea rows={2} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
          <div className="flex gap-2 sm:col-span-2"><Button>{form._id ? 'Save changes' : 'Create job'}</Button><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button></div>
        </form>
      )}

      {!jobs ? <Spinner /> : jobs.length === 0 ? (
        <Empty title="No jobs yet" hint={canEdit ? 'Add your first job, then link candidates to it.' : 'A recruiter has not added any jobs yet.'} />
      ) : (
        <ul className="divide-y divide-rule rounded-md border border-rule bg-white">
          {jobs.map((j) => (
            <li key={j._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{j.title} <span className={`ml-2 rounded px-1.5 py-0.5 text-xs font-medium ${j.status === 'open' ? 'bg-teal/10 text-teal-dark' : 'bg-fog text-steel'}`}>{j.status}</span></p>
                <p className="text-sm text-steel">{[j.department, j.location].filter(Boolean).join(' · ') || 'No department or location'} · {j.candidateCount} candidate{j.candidateCount === 1 ? '' : 's'}</p>
                {j.requiredSkills.length > 0 && <p className="mt-1 text-sm">{j.requiredSkills.join(', ')}</p>}
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={() => setForm({ ...j, requiredSkills: j.requiredSkills.join(', ') })}>Edit</Button>
                  <Button variant="danger" onClick={() => remove(j)}>Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
