// Real end-to-end check against a RUNNING server and the REAL Groq API.
// Usage (after `npm run seed` and `npm run dev`, with GROQ_API_KEY set):  npm run smoke:chat
const BASE = process.env.API_URL || 'http://localhost:4000/api';

async function call(path, body, token) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

(async () => {
  const login = await call('/auth/login', { email: 'recruiter@defitex.test', password: 'recruiter123' });
  const token = login.body.token;
  const questions = [
    'Which jobs are currently open?',
    'Who can join within 15 days?',
    'Which candidates have Python skills?',
    'What does our recruitment policy say about interviews?',
    'Which candidates satisfy the eligibility criteria mentioned in the policy?',
    'What is the company parking reimbursement policy?', // expected: "I don't know..."
    'Move Rohan Mehta to screening', // expected: a pending proposal, NOT an update
  ];
  for (const q of questions) {
    const { status, body } = await call('/chat', { messages: [{ role: 'user', content: q }] }, token);
    console.log(`\nQ: ${q}\nHTTP ${status}`);
    if (status !== 200) { console.log(body); continue; }
    console.log('tools:', body.toolsUsed.join(', ') || '(none)');
    console.log('A:', body.reply);
    body.citations.forEach((c) => console.log(`  [${c.n}] ${c.type}: ${c.label}`));
    body.actions.forEach((a) => console.log(`  PENDING: ${a.candidateName} ${a.from} -> ${a.to} (id ${a.id}) - not applied until confirmed`));
  }
})();
