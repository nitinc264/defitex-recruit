import React, { useState } from 'react';
import { api, setToken } from './api.js';
import { Banner, Button, Field, inputCls } from './ui.jsx';

const DEMO = [
  { role: 'Recruiter', email: 'recruiter@defitex.test', password: 'recruiter123', note: 'Can edit data, import, upload and confirm AI changes' },
  { role: 'Viewer', email: 'viewer@defitex.test', password: 'viewer123', note: 'Read-only; can chat, but cannot change anything' },
];

export default function Login({ onLogin }) {
  const [email, setEmail] = useState(DEMO[0].email);
  const [password, setPassword] = useState(DEMO[0].password);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token, user } = await api.post('/auth/login', { email, password });
      setToken(token);
      onLogin(user);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-4xl items-center gap-10 px-5 py-10 md:grid-cols-2">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight">Defitex Recruit</h1>
        <p className="mt-3 max-w-sm text-steel">Track jobs and candidates, import messy spreadsheets, and ask the assistant questions backed by your live data and policy documents.</p>
        <div className="mt-8 space-y-3">
          {DEMO.map((d) => (
            <button key={d.role} type="button" onClick={() => { setEmail(d.email); setPassword(d.password); }}
              className="block w-full rounded-md border border-rule bg-white p-3 text-left hover:border-teal">
              <span className="font-medium">{d.role}</span>
              <span className="block text-sm text-steel">{d.note}</span>
            </button>
          ))}
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-md border border-rule bg-white p-6">
        <h2 className="text-lg font-semibold">Sign in</h2>
        <Banner>{error}</Banner>
        <Field label="Email"><input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <Button className="w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </main>
  );
}
