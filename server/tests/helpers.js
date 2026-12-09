const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../src/app');
const models = require('../src/models');

const TEST_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/defitex_test';

async function connect() {
  await mongoose.connect(TEST_URI);
}
async function reset() {
  await Promise.all(Object.values(models).filter((m) => m.deleteMany).map((m) => m.deleteMany({})));
}
async function disconnect() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

// The only fake in the suite: the LLM. Everything else (tools, DB, permissions) is real.
// `steps` are functions (messages) => assistant message; each LLM call consumes the next step.
function scriptedLlm(steps) {
  let i = 0;
  const fn = async ({ messages }) => {
    const step = steps[Math.min(i++, steps.length - 1)];
    return { choices: [{ message: { role: 'assistant', ...step(messages) } }] };
  };
  fn.calls = () => i;
  return fn;
}
const toolCall = (name, args, id = 'call_1') => ({
  content: null,
  tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
});
const say = (text) => ({ content: text });
const lastToolResult = (messages) => JSON.parse([...messages].reverse().find((m) => m.role === 'tool').content);

function makeApi() {
  const holder = { llm: null };
  const app = createApp({ llm: (args) => holder.llm(args) });
  const api = request(app);
  return { api, holder };
}
async function tokenFor(api, role) {
  const email = role === 'recruiter' ? 'recruiter@defitex.test' : 'viewer@defitex.test';
  const password = role === 'recruiter' ? 'recruiter123' : 'viewer123';
  const res = await api.post('/api/auth/login').send({ email, password });
  return res.body.token;
}
const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function seedBasics() {
  const job = await models.Job.create({ title: 'Backend Engineer', status: 'open', requiredSkills: ['Node.js', 'MongoDB'] });
  const closed = await models.Job.create({ title: 'DevOps Engineer', status: 'closed' });
  const a = await models.Candidate.create({ name: 'Aarav Sharma', email: 'aarav@example.com', skills: ['Python', 'Node.js'], experienceYears: 4, noticePeriodDays: 10, stage: 'applied', job: job._id });
  const b = await models.Candidate.create({ name: 'Diya Patel', email: 'diya@example.com', skills: ['React'], experienceYears: 3, noticePeriodDays: 45, stage: 'screening', job: job._id });
  const c = await models.Candidate.create({ name: 'Unknown Notice', email: 'u@example.com', skills: ['Python'], experienceYears: 2, noticePeriodDays: null, stage: 'applied' });
  return { job, closed, a, b, c };
}

module.exports = { connect, reset, disconnect, scriptedLlm, toolCall, say, lastToolResult, makeApi, tokenFor, auth, seedBasics, models };
