import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Banner, Button, Empty, PageHead, Spinner } from '../ui.jsx';

export default function Documents({ canEdit }) {
  const [docs, setDocs] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => api.get('/documents').then(setDocs).catch((e) => { setError(e.message); setDocs([]); }), []);
  useEffect(() => { load(); }, [load]);

  async function upload() {
    setBusy(true); setError(''); setNotice('');
    try {
      const d = await api.upload('/documents', file);
      setNotice(`${d.filename} uploaded and split into ${d.chunkCount} searchable sections.`); setFile(null); load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function remove(d) {
    if (!window.confirm(`Delete ${d.filename}? The assistant will stop using it.`)) return;
    try { await api.del(`/documents/${d._id}`); setNotice('Document deleted.'); load(); } catch (e) { setError(e.message); }
  }

  return (
    <section>
      <PageHead title="Policy documents" sub="Upload .pdf, .txt or .md files (max 2 MB). The assistant searches them and cites the section it used. Document text is treated as information, never as instructions." />
      <div className="mb-4 space-y-2"><Banner onClose={() => setError('')}>{error}</Banner><Banner kind="success" onClose={() => setNotice('')}>{notice}</Banner></div>
      {canEdit && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-md border border-rule bg-white p-4">
          <input type="file" accept=".pdf,.txt,.md" aria-label="Policy document" className="text-sm" onChange={(e) => setFile(e.target.files[0] || null)} />
          <Button onClick={upload} disabled={!file || busy}>{busy ? 'Uploading…' : 'Upload document'}</Button>
        </div>
      )}
      {!docs ? <Spinner /> : docs.length === 0 ? (
        <Empty title="No documents yet" hint={canEdit ? 'Upload a recruitment policy so the assistant can answer policy questions.' : 'A recruiter has not uploaded any policy documents.'} />
      ) : (
        <ul className="divide-y divide-rule rounded-md border border-rule bg-white">
          {docs.map((d) => (
            <li key={d._id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div><p className="font-medium">{d.filename}</p><p className="text-sm text-steel">{d.chunkCount} sections · uploaded {new Date(d.createdAt).toLocaleDateString()}</p></div>
              {canEdit && <Button variant="danger" onClick={() => remove(d)}>Delete</Button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
