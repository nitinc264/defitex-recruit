// OFFLINE STAND-IN for the LLM - NOT a real model. It speaks the same OpenAI-compatible
// protocol as Groq, makes real tool calls, and summarises real tool results with simple rules.
// Use it to demo/test the app without an API key:
//   node scripts/mock-llm.js            (listens on :4010)
//   set GROQ_BASE_URL=http://localhost:4010/v1   (then start the API)
const http = require('http');

const DONT_KNOW = "I don't know based on the available information.";
const call = (name, args, id = 'call_' + name) => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const say = (content) => ({ role: 'assistant', content });
const parse = (m) => JSON.parse(m.content);
const names = (list) => list.map((c) => `${c.name} [${c.ref}]`).join(', ');

function decide(messages) {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  const q = messages[lastUser].content.toLowerCase();
  const tools = messages.slice(lastUser + 1).filter((m) => m.role === 'tool').map(parse);
  const steps = tools.length;
  const last = tools[steps - 1];

  const move = q.match(/move (.+?) to (applied|screening|interview|offer|hired|rejected)/);
  if (move) {
    if (!steps) return call('search_candidates', { name: move[1] });
    if (steps === 1) {
      if (!last.candidates?.length) return say(DONT_KNOW);
      return call('propose_stage_change', { candidate_id: last.candidates[0].ref.replace('cand:', ''), new_stage: move[2] }, 'call_propose');
    }
    return say(last.error ? `I could not propose that: ${last.error}` : `I prepared a change for ${last.proposal.candidateName}: ${last.proposal.from} → ${last.proposal.to}. Nothing has changed yet; please press Confirm below.`);
  }

  if (/eligib/.test(q)) {
    if (!steps) return call('search_policy', { query: 'eligibility criteria shortlisting' });
    if (steps === 1) return call('search_candidates', { max_notice_days: 30, min_experience: 2 });
    const ex = tools[0].excerpts?.[0];
    if (!ex) return say(DONT_KNOW);
    return say(`Applying the policy's shortlisting criteria (2+ years experience, notice of 30 days or less) [${ex.ref}], these candidates qualify: ${names(last.candidates || [])}.`);
  }

  if (!steps) {
    const days = q.match(/within (\d+) days/);
    if (days) return call('search_candidates', { max_notice_days: Number(days[1]) });
    if (/python/.test(q)) return call('search_candidates', { skills: ['Python'] });
    if (/jobs?\b/.test(q) && /open|current/.test(q)) return call('list_jobs', { status: 'open' });
    if (/candidate/.test(q)) return call('search_candidates', {});
    return call('search_policy', { query: q });
  }
  if (last.candidates) return say(last.candidates.length ? `Matching candidates: ${names(last.candidates)}.${last.note ? ' ' + last.note : ''}` : DONT_KNOW);
  if (last.jobs) return say(last.jobs.length ? `Open jobs: ${last.jobs.map((j) => `${j.title} [${j.ref}]`).join(', ')}.` : DONT_KNOW);
  if (last.excerpts) {
    if (!last.excerpts.length) return say(DONT_KNOW);
    const e = last.excerpts[0];
    return say(`From ${e.document}: ${e.text.replace(/<<<EXCERPT\n|\nEXCERPT>>>/g, '').slice(0, 320)}… [${e.ref}]`);
  }
  return say(DONT_KNOW);
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    try { res.end(JSON.stringify({ choices: [{ message: decide(JSON.parse(body).messages) }] })); }
    catch (e) { res.statusCode = 400; res.end(JSON.stringify({ error: e.message })); }
  });
}).listen(process.env.MOCK_PORT || 4010, () => console.log('Mock LLM (not a real model) on :' + (process.env.MOCK_PORT || 4010)));
