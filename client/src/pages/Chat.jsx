import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Button, PageHead, StageTrack, inputCls } from '../ui.jsx';

const EXAMPLES = [
  'Who can join within 15 days?',
  'Which candidates have Python skills?',
  'Which jobs are currently open?',
  'What does our recruitment policy say about interviews?',
  'Which candidates satisfy the eligibility criteria mentioned in the policy?',
  'Move Rohan Mehta to screening',
];

// Turns "[1]" markers into small badges. Markers only exist for sources the SERVER verified.
function CitationText({ children }) {
  return React.Children.map(children, (child) => {
    if (typeof child !== 'string') return child;

    return child.split(/(\[\d+\])/).map((part, i) =>
      /^\[\d+\]$/.test(part)
        ? <sup key={i} className="mx-0.5 rounded bg-teal/15 px-1 text-xs font-semibold text-teal-dark">{part.slice(1, -1)}</sup>
        : <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
}

function Reply({ text }) {
  return (
    <div className="space-y-2 break-words leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          p: ({ children }) => (
            <p className="whitespace-pre-wrap">
              <CitationText>{children}</CitationText>
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold">
              <CitationText>{children}</CitationText>
            </strong>
          ),
          em: ({ children }) => (
            <em><CitationText>{children}</CitationText></em>
          ),
          ul: ({ children }) => (
            <ul className="ml-5 list-disc space-y-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="ml-5 list-decimal space-y-1">{children}</ol>
          ),
          li: ({ children }) => (
            <li><CitationText>{children}</CitationText></li>
          ),
          h1: ({ children }) => (
            <h3 className="text-lg font-semibold">{children}</h3>
          ),
          h2: ({ children }) => (
            <h3 className="text-base font-semibold">{children}</h3>
          ),
          h3: ({ children }) => (
            <h3 className="font-semibold">{children}</h3>
          ),
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-rule bg-white px-3 py-2 text-left font-semibold">
              <CitationText>{children}</CitationText>
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-rule px-3 py-2">
              <CitationText>{children}</CitationText>
            </td>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-teal pl-3 text-steel">
              {children}
            </blockquote>
          ),
          a: ({ children }) => <span>{children}</span>,
          img: () => null,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Sources({ citations }) {
  const [open, setOpen] = useState(null);
  if (!citations?.length) return null;
  return (
    <div className="mt-3 border-t border-rule pt-2">
      <p className="mb-1 text-xs font-medium text-steel">Sources checked against the database and documents</p>
      <ul className="space-y-1">
        {citations.map((c) => (
          <li key={c.ref} className="text-sm">
            <button onClick={() => setOpen(open === c.n ? null : c.n)} className="text-left hover:underline" aria-expanded={open === c.n}>
              <span className="mr-1.5 rounded bg-teal/15 px-1 text-xs font-semibold text-teal-dark">{c.n}</span>
              <span className="font-medium">{c.label}</span>
              <span className="ml-1.5 text-steel">{c.type === 'candidate' ? 'candidate record' : c.type === 'job' ? 'job record' : 'document excerpt'}</span>
            </button>
            {open === c.n && <p className="mt-1 whitespace-pre-wrap rounded bg-fog p-2 text-steel">{c.detail}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The amber card is the only place a change can be approved. Nothing is written until Confirm.
function ActionCard({ a, canConfirm, onConfirm, onCancel }) {
  const done = ['confirmed', 'cancelled'].includes(a.ui);
  return (
    <div className="mt-3 rounded-md border border-amber bg-amber-soft p-3" role="group" aria-label="Proposed change">
      <p className="text-sm font-medium">{done ? (a.ui === 'confirmed' ? 'Change applied' : 'Change cancelled') : 'Proposed change · not applied yet'}</p>
      <p className="mt-1 text-sm">{a.candidateName}</p>
      <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
        <div><p className="text-steel">Current stage</p><StageTrack stage={a.from} /></div>
        <div><p className="text-steel">Proposed stage</p><StageTrack stage={a.to} /></div>
      </div>
      {a.message && <p className={`mt-2 text-sm ${a.ui === 'error' ? 'text-danger' : 'text-teal-dark'}`} role="status">{a.message}</p>}
      {!done && (
        <div className="mt-3 flex gap-2">
          <Button variant="amber" disabled={a.ui === 'working' || !canConfirm} onClick={onConfirm}>{a.ui === 'working' ? 'Applying…' : 'Confirm'}</Button>
          <Button variant="ghost" disabled={a.ui === 'working'} onClick={onCancel}>Cancel</Button>
          {!canConfirm && <span className="self-center text-xs text-steel">Viewers cannot confirm changes.</span>}
        </div>
      )}
    </div>
  );
}

export default function Chat({ canEdit }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages, busy]);

  async function send(text) {
    const content = text.trim();
    if (!content || busy) return;
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: 'user', content }]); setInput(''); setBusy(true);
    try {
      const r = await api.post('/chat', { messages: [...history, { role: 'user', content }] });
      setMessages((m) => [...m, { role: 'assistant', content: r.reply, citations: r.citations, toolsUsed: r.toolsUsed, actions: r.actions.map((a) => ({ ...a, ui: 'pending' })) }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: e.message, error: true }]);
    } finally { setBusy(false); }
  }

  const patchAction = (mi, id, patch) =>
    setMessages((ms) => ms.map((m, i) => (i !== mi ? m : { ...m, actions: m.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) })));

  async function decide(mi, a, verb) {
    patchAction(mi, a.id, { ui: 'working', message: '' });
    try {
      await api.post(`/actions/${a.id}/${verb}`);
      patchAction(mi, a.id, verb === 'confirm'
        ? { ui: 'confirmed', message: `${a.candidateName} is now in "${a.to}".` }
        : { ui: 'cancelled', message: 'No changes were made.' });
    } catch (e) {
      // Server refused (stale, expired, already used, not allowed): show why, keep the card visible.
      patchAction(mi, a.id, { ui: 'error', message: e.message });
    }
  }

  return (
    <section className="flex h-[calc(100vh-8rem)] min-h-[28rem] flex-col md:h-[calc(100vh-4rem)]">
      <PageHead title="Assistant" sub="Ask about candidates, jobs and policy. Answers come from live data and your uploaded documents, with sources." />
      <div className="flex-1 space-y-4 overflow-y-auto rounded-md border border-rule bg-white p-4" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="mb-3 text-sm text-steel">Try one of these:</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((q) => (
                <button key={q} onClick={() => send(q)} className="rounded-md border border-rule bg-fog px-3 py-1.5 text-left text-sm hover:border-teal">{q}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, mi) => (
          <div key={mi} data-role={m.role} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-md bg-ink px-3 py-2 text-white' : 'max-w-[92%]'}>
            {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.content}</p> : m.error ? (
              <p className="rounded-md border border-danger/30 bg-red-50 px-3 py-2 text-sm text-danger" role="alert">{m.content}</p>
            ) : (
              <div className="rounded-md bg-fog px-3 py-2">
                <Reply text={m.content} />
                <Sources citations={m.citations} />
                {m.actions?.map((a) => (
                  <ActionCard key={a.id} a={a} canConfirm={canEdit} onConfirm={() => decide(mi, a, 'confirm')} onCancel={() => decide(mi, a, 'cancel')} />
                ))}
                {m.toolsUsed?.length > 0 && <p className="mt-2 text-xs text-steel">Looked up: {[...new Set(m.toolsUsed)].join(', ')}</p>}
              </div>
            )}
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-sm text-steel" role="status"><span className="size-4 animate-spin rounded-full border-2 border-rule border-t-teal" /> Looking that up…</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="mt-3 flex gap-2">
        <input className={inputCls} aria-label="Message" placeholder="Ask a question…" value={input} maxLength={2000} onChange={(e) => setInput(e.target.value)} disabled={busy} />
        <Button disabled={busy || !input.trim()}>Send</Button>
      </form>
    </section>
  );
}
