const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

const jwt = require('jsonwebtoken');
const config = require('../src/config');
const H = require('./helpers');
let api, rec, viewer, ids;
beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); viewer = await H.tokenFor(api, 'viewer'); });
beforeEach(async () => { await H.reset(); ids = await H.seedBasics(); });
afterAll(H.disconnect);

test('login rejects bad credentials', async () => {
  expect((await api.post('/api/auth/login').send({ email: 'recruiter@defitex.test', password: 'wrong' })).status).toBe(401);
});

test('no token or a forged token -> 401', async () => {
  expect((await api.get('/api/jobs')).status).toBe(401);
  const forged = jwt.sign({ id: 'u-viewer', role: 'recruiter' }, 'not-the-server-secret');
  expect((await api.get('/api/jobs').set(H.auth(forged))).status).toBe(401);
});

test('viewer can read everything', async () => {
  for (const url of ['/api/jobs', '/api/candidates', '/api/documents']) expect((await api.get(url).set(H.auth(viewer))).status).toBe(200);
});

test('viewer is blocked from every write, and nothing changes', async () => {
  const v = H.auth(viewer);
  const { a, job } = ids;
  const attempts = [
    api.post('/api/jobs').set(v).send({ title: 'X' }),
    api.put(`/api/jobs/${job._id}`).set(v).send({ title: 'Y' }),
    api.delete(`/api/jobs/${job._id}`).set(v),
    api.post('/api/candidates').set(v).send({ name: 'N', email: 'n@x.com' }),
    api.put(`/api/candidates/${a._id}`).set(v).send({ stage: 'hired' }),
    api.delete(`/api/candidates/${a._id}`).set(v),
    api.post('/api/documents').set(v).attach('file', Buffer.from('hello world'), 'a.txt'),
    api.post('/api/import').set(v).attach('file', Buffer.from('name,email\nA,a@x.com'), 'a.csv'),
  ];
  for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
  expect((await H.models.Candidate.findById(a._id)).stage).toBe('applied');
  expect(await H.models.Job.countDocuments()).toBe(2);
  expect(await H.models.Candidate.countDocuments()).toBe(3);
});

test('role comes from the signed token, not from request body or headers', async () => {
  const res = await api.post('/api/jobs').set(H.auth(viewer)).set('X-Role', 'recruiter').send({ title: 'Sneaky', role: 'recruiter' });
  expect(res.status).toBe(403);
});
