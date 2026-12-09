// Real end-to-end check against a RUNNING server and the REAL Groq API.
// Usage: npm run smoke:chat

const BASE = process.env.API_URL || 'http://localhost:4000/api';
const DELAY_MS = 65000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(path, body, token) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });

  return {
    status: res.status,
    body: await res.json(),
  };
}

(async () => {
  const login = await call('/auth/login', {
    email: 'recruiter@defitex.test',
    password: 'recruiter123',
  });

  if (login.status !== 200 || !login.body.token) {
    console.error('Login failed:', login.body);
    process.exitCode = 1;
    return;
  }

  const token = login.body.token;

  const questions = [
    'Which jobs are currently open?',
    'Who can join within 15 days?',
    'Which candidates have Python skills?',
    'What does our recruitment policy say about interviews?',
    'Which candidates satisfy the eligibility criteria mentioned in the policy?',
    'What is the company parking reimbursement policy?',
    'Move Rohan Mehta to screening',
  ];

  let passed = 0;
  let failed = 0;

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];

    if (i > 0) {
      console.log('\nWaiting 65 seconds to avoid Groq rate limits...');
      await sleep(DELAY_MS);
    }

    console.log(`\n[${i + 1}/${questions.length}] Q: ${q}`);

    try {
      const { status, body } = await call(
        '/chat',
        { messages: [{ role: 'user', content: q }] },
        token
      );

      console.log(`HTTP ${status}`);

      if (status !== 200) {
        console.log(body);
        failed++;
        continue;
      }

      console.log('tools:', (body.toolsUsed || []).join(', ') || '(none)');
      console.log('A:', body.reply);

      (body.citations || []).forEach((c) =>
        console.log(`  [${c.n}] ${c.type}: ${c.label}`)
      );

      (body.actions || []).forEach((a) =>
        console.log(
          `  PENDING: ${a.candidateName} ${a.from} -> ${a.to} (id ${a.id}) - not applied until confirmed`
        )
      );

      passed++;
    } catch (error) {
      console.error('Request failed:', error.message);
      failed++;
    }
  }

  console.log('\n========================================');
  console.log('SMOKE TEST SUMMARY');
  console.log('========================================');
  console.log(`Total requests: ${questions.length}`);
  console.log(`Successful: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log('========================================');

  if (failed > 0) {
    process.exitCode = 1;
  }
})().catch((error) => {
  console.error('Smoke test failed:', error.message);
  process.exitCode = 1;
});