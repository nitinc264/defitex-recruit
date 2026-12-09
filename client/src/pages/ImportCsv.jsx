import React, { useState } from 'react';
import { api } from '../api.js';
import { Banner, Button, PageHead } from '../ui.jsx';

const tone = { imported: 'text-teal-dark', rejected: 'text-danger', duplicate: 'text-amber' };

export default function ImportCsv({ canEdit }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [show, setShow] = useState('all');

  async function run() {
    setBusy(true); setError(''); setResult(null);
    try { setResult(await api.upload('/import', file)); setShow('all'); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const rows = result ? result.rows.filter((r) => show === 'all' || r.status === show) : [];
  const figures = result && [
    ['Imported', result.imported, 'imported'], ['Rejected', result.rejected, 'rejected'],
    ['Duplicates skipped', result.duplicates, 'duplicate'], ['Cells cleaned', result.cleanedCells, null],
  ];

  return (
    <section>
      <PageHead title="Import candidates" sub="Upload a CSV. Names, emails, skills, experience and notice period are cleaned and validated before anything is saved." />
      {!canEdit && <Banner kind="info">Only recruiters can import. You can still look at the sample file.</Banner>}
      <div className="my-4 flex flex-wrap items-center gap-3 rounded-md border border-rule bg-white p-4">
        <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => setFile(e.target.files[0] || null)} className="text-sm" disabled={!canEdit} />
        <Button onClick={run} disabled={!file || busy || !canEdit}>{busy ? 'Importing…' : 'Import file'}</Button>
        <a className="text-sm text-teal-dark underline" href="/sample-candidates-messy.csv" download>Download sample messy CSV</a>
      </div>
      <Banner onClose={() => setError('')}>{error}</Banner>

      {result && (
        <div className="space-y-4">
          <Banner kind="success">Read {result.totalRows} rows: {result.imported} imported, {result.rejected} rejected, {result.duplicates} duplicates skipped.</Banner>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-4">
            {figures.map(([label, n, key]) => (
              <button key={label} disabled={!key} onClick={() => setShow(key)} className="bg-white px-4 py-3 text-left enabled:hover:bg-fog">
                <dd className="text-2xl font-semibold">{n}</dd><dt className="text-sm text-steel">{label}</dt>
              </button>
            ))}
          </dl>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-steel">Showing</span>
            {['all', 'imported', 'rejected', 'duplicate'].map((s) => (
              <button key={s} onClick={() => setShow(s)} className={`rounded px-2 py-1 ${show === s ? 'bg-ink text-white' : 'bg-white text-steel'}`}>{s}</button>
            ))}
          </div>
          <ul className="divide-y divide-rule rounded-md border border-rule bg-white">
            {rows.map((r) => (
              <li key={r.row} className="px-4 py-2.5 text-sm">
                <p><span className="text-steel">Row {r.row}</span> · <span className="font-medium">{r.label}</span> · <span className={`font-medium ${tone[r.status]}`}>{r.status}</span></p>
                {r.reasons.map((x) => <p key={x} className="text-steel">{r.status === 'imported' ? 'Note: ' : ''}{x}</p>)}
                {r.changes.map((x) => <p key={x} className="text-steel">Cleaned: {x}</p>)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
