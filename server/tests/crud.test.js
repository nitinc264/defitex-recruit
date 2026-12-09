const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

const H = require('./helpers');
let api, rec;
beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); });
beforeEach(H.reset);
afterAll(H.disconnect);

describe('Jobs CRUD', () => {
  test('create, list, update, delete', async () => {
    const created = await api.post('/api/jobs').set(H.auth(rec)).send({ title: 'Data Analyst', requiredSkills: 'python, sql' });
    expect(created.status).toBe(201);
    expect(created.body.requiredSkills).toEqual(['Python', 'SQL']);

    const list = await api.get('/api/jobs').set(H.auth(rec));
    expect(list.body).toHaveLength(1);

    const upd = await api.put(`/api/jobs/${created.body._id}`).set(H.auth(rec)).send({ status: 'closed' });
    expect(upd.body.status).toBe('closed');

    expect((await api.delete(`/api/jobs/${created.body._id}`).set(H.auth(rec))).status).toBe(200);
    expect((await api.get('/api/jobs').set(H.auth(rec))).body).toHaveLength(0);
  });

  test('rejects a job without a title', async () => {
    const res = await api.post('/api/jobs').set(H.auth(rec)).send({ department: 'X' });
    expect(res.status).toBe(400);
  });

  test('deleting a job keeps candidates but unassigns them', async () => {
    const { job, a } = await H.seedBasics();
    await api.delete(`/api/jobs/${job._id}`).set(H.auth(rec));
    const c = await H.models.Candidate.findById(a._id);
    expect(c.job).toBeNull();
  });
});

describe('Candidates CRUD', () => {
  test('create normalises fields and links a job', async () => {
    const { job } = await H.seedBasics();
    const res = await api.post('/api/candidates').set(H.auth(rec)).send({
      name: '  zara   KHAN ', email: 'ZARA@Example.com', skills: 'js, react', experienceYears: '3', noticePeriodDays: 15, job: String(job._id),
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Zara Khan', email: 'zara@example.com', skills: ['JavaScript', 'React'], stage: 'applied' });
    expect(res.body.job.title).toBe('Backend Engineer');
  });

  test('rejects invalid email and duplicate email', async () => {
    expect((await api.post('/api/candidates').set(H.auth(rec)).send({ name: 'A', email: 'nope' })).status).toBe(400);
    await api.post('/api/candidates').set(H.auth(rec)).send({ name: 'A', email: 'a@x.com' });
    const dup = await api.post('/api/candidates').set(H.auth(rec)).send({ name: 'B', email: 'A@x.com' });
    expect(dup.status).toBe(409);
  });

  test('update moves stage, bumps version, ignores forbidden fields', async () => {
    const { a } = await H.seedBasics();
    const res = await api.put(`/api/candidates/${a._id}`).set(H.auth(rec)).send({ stage: 'interview', version: 999 });
    expect(res.body.stage).toBe('interview');
    expect(res.body.version).toBe(2); // incremented by the server, client value ignored
    const bad = await api.put(`/api/candidates/${a._id}`).set(H.auth(rec)).send({ stage: 'teleported' });
    expect(bad.status).toBe(400);
  });

  test('list filters by stage and text; delete works', async () => {
    const { a } = await H.seedBasics();
    expect((await api.get('/api/candidates?stage=screening').set(H.auth(rec))).body).toHaveLength(1);
    expect((await api.get('/api/candidates?q=python').set(H.auth(rec))).body).toHaveLength(2);
    await api.delete(`/api/candidates/${a._id}`).set(H.auth(rec));
    expect(await H.models.Candidate.countDocuments()).toBe(2);
  });
});

test('query-operator injection in list filters is neutralised', async () => {
  await H.seedBasics();
  const res = await api.get('/api/candidates?stage[$ne]=applied').set(H.auth(rec));
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(0); // treated as the literal string, not as a $ne operator
});
