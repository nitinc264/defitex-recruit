import React, { useEffect, useState } from 'react';
import { api, hasToken, setToken } from './api.js';
import Login from './Login.jsx';
import Jobs from './pages/Jobs.jsx';
import Candidates from './pages/Candidates.jsx';
import ImportCsv from './pages/ImportCsv.jsx';
import Documents from './pages/Documents.jsx';
import Chat from './pages/Chat.jsx';
import { Spinner } from './ui.jsx';

const TABS = [
  ['assistant', 'Assistant', Chat],
  ['candidates', 'Candidates', Candidates],
  ['jobs', 'Jobs', Jobs],
  ['import', 'Import CSV', ImportCsv],
  ['documents', 'Policy documents', Documents],
];

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(hasToken());
  const [tab, setTab] = useState('assistant');

  useEffect(() => {
    if (hasToken()) api.get('/me').then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setChecking(false));
    const out = () => setUser(null);
    window.addEventListener('signed-out', out);
    return () => window.removeEventListener('signed-out', out);
  }, []);

  if (checking) return <Spinner label="Checking session…" />;
  if (!user) return <Login onLogin={setUser} />;

  const canEdit = user.role === 'recruiter';
  const Page = TABS.find((t) => t[0] === tab)[2];

  return (
    <div className="min-h-screen md:grid md:grid-cols-[14rem_1fr]">
      <aside className="border-b border-rule bg-ink text-white md:sticky md:top-0 md:h-screen md:border-b-0">
        <div className="flex items-center justify-between px-4 py-3 md:block md:py-5">
          <p className="text-lg font-semibold tracking-tight">Defitex Recruit</p>
          <div className="text-right text-xs text-white/70 md:mt-1 md:text-left">
            {user.name} · <span className="font-medium text-amber">{user.role}</span>
            <button className="ml-2 underline hover:text-white" onClick={() => { setToken(null); setUser(null); }}>Sign out</button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:px-3">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-left text-sm ${tab === id ? 'bg-white/15 font-medium' : 'text-white/75 hover:bg-white/10'}`}>
              {label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-4 py-6 md:px-8">
        {!canEdit && (
          <p className="mb-4 rounded-md bg-white px-3 py-2 text-sm text-steel">You are signed in as a <b>viewer</b>: you can browse and ask questions, but editing is disabled.</p>
        )}
        <Page canEdit={canEdit} user={user} />
      </main>
    </div>
  );
}
