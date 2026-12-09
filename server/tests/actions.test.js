const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

const fs = require('fs');
const path = require('path');
const H = require('./helpers');

let api, holder, rec, viewer, ids;
beforeAll(async () => { await H.connect(); ({ api, holder } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); viewer = await H.tokenFor(api, 'viewer'); });
beforeEach(async () => { await H.reset(); ids = await H.seedBasics(); });
afterAll(H.disconnect);

const stageOf = async (id) => (await H.models.Candidate.findById(id)).stage;
const proposeVia = (token, candidate, stage) => {
  holder.llm = H.scriptedLlm([
    () => H.toolCall('propose_stage_change', { candidate_id: String(candidate._id), new_stage: stage }),
    () => H.say('I prepared the change. Please confirm.'),
  ]);
  return api.post('/api/chat').set(H.auth(token)).send({ messages: [{ role: 'user', content: `Move ${candidate.name} to ${stage}` }] });
};
const confirm = (token, id) => api.post(`/api/actions/${id}/confirm`).set(H.auth(token));

test('proposal does NOT modify the record; confirm does, once', async () => {
  const res = await proposeVia(rec, ids.a, 'interview');
  const [action] = res.body.actions;
  expect(action).toMatchObject({ candidateName: 'Aarav Sharma', from: 'applied', to: 'interview', status: 'pending' });
  expect(await stageOf(ids.a._id)).toBe('applied'); // unchanged before confirmation

  const ok = await confirm(rec, action.id);
  expect(ok.status).toBe(200);
  expect(ok.body.candidate.stage).toBe('interview');
  expect(await stageOf(ids.a._id)).toBe('interview');
});

test('duplicate confirmation is rejected', async () => {
  const [action] = (await proposeVia(rec, ids.a, 'screening')).body.actions;
  const [r1, r2] = await Promise.all([confirm(rec, action.id), confirm(rec, action.id)]); // concurrent double click
  expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  expect((await confirm(rec, action.id)).status).toBe(409);
  expect((await H.models.Candidate.findById(ids.a._id)).version).toBe(2); // applied exactly once
});

test('cancel leaves data untouched and blocks later confirm', async () => {
  const [action] = (await proposeVia(rec, ids.a, 'offer')).body.actions;
  expect((await api.post(`/api/actions/${action.id}/cancel`).set(H.auth(rec))).body.action.status).toBe('cancelled');
  expect((await confirm(rec, action.id)).status).toBe(409);
  expect(await stageOf(ids.a._id)).toBe('applied');
});

test('stale: record edited after the proposal -> confirm refused, nothing changes', async () => {
  const [action] = (await proposeVia(rec, ids.a, 'interview')).body.actions;
  await api.put(`/api/candidates/${ids.a._id}`).set(H.auth(rec)).send({ stage: 'rejected' }); // someone else edits
  const res = await confirm(rec, action.id);
  expect(res.status).toBe(409);
  expect(res.body.error).toMatch(/changed since/);
  expect(await stageOf(ids.a._id)).toBe('rejected');
  expect((await H.models.PendingAction.findById(action.id)).status).toBe('stale');
});

test('expired proposals cannot be confirmed', async () => {
  const [action] = (await proposeVia(rec, ids.a, 'interview')).body.actions;
  await H.models.PendingAction.updateOne({ _id: action.id }, { expiresAt: new Date(Date.now() - 1000) });
  expect((await confirm(rec, action.id)).status).toBe(410);
  expect(await stageOf(ids.a._id)).toBe('applied');
});

describe('server-side permissions', () => {
  test('viewer cannot create a proposal through chat', async () => {
    const res = await proposeVia(viewer, ids.a, 'hired');
    expect(res.body.actions).toEqual([]);
    expect(await H.models.PendingAction.countDocuments()).toBe(0);
  });

  test('viewer cannot confirm a recruiter\'s proposal (403) and the proposal stays pending', async () => {
    const [action] = (await proposeVia(rec, ids.a, 'interview')).body.actions;
    expect((await confirm(viewer, action.id)).status).toBe(403);
    expect(await stageOf(ids.a._id)).toBe('applied');
    expect((await H.models.PendingAction.findById(action.id)).status).toBe('pending');
  });

  test('viewer cannot cancel a recruiter\'s proposal', async () => {
    const [action] = (await proposeVia(rec, ids.a, 'interview')).body.actions;
    expect((await api.post(`/api/actions/${action.id}/cancel`).set(H.auth(viewer))).status).toBe(409);
    expect((await H.models.PendingAction.findById(action.id)).status).toBe('pending');
  });

  test('a recruiter cannot confirm an action proposed by another user', async () => {
    const a = await H.models.PendingAction.create({ candidate: ids.a._id, candidateName: 'x', from: 'applied', to: 'offer', candidateVersion: 1, proposedBy: 'someone-else', expiresAt: new Date(Date.now() + 1e5) });
    expect((await confirm(rec, a._id)).status).toBe(403);
  });
});

describe('validation and abuse resistance', () => {
  test('invalid stage / unknown candidate / no-op change produce no proposal', async () => {
    const { proposeStageChange } = require('../src/services/actions');
    const user = { id: 'u-recruiter', role: 'recruiter' };
    await expect(proposeStageChange({ user, candidateId: String(ids.a._id), newStage: 'astronaut' })).rejects.toMatchObject({ status: 400 });
    await expect(proposeStageChange({ user, candidateId: '64b64b64b64b64b64b64b64b', newStage: 'offer' })).rejects.toMatchObject({ status: 404 });
    await expect(proposeStageChange({ user, candidateId: String(ids.a._id), newStage: 'applied' })).rejects.toMatchObject({ status: 400 });
    expect(await H.models.PendingAction.countDocuments()).toBe(0);
  });

  test('identical live proposal is reused, not duplicated', async () => {
    await proposeVia(rec, ids.a, 'interview');
    await proposeVia(rec, ids.a, 'interview');
    expect(await H.models.PendingAction.countDocuments()).toBe(1);
  });

  test('prompt injection in an uploaded document: a model that OBEYS it still cannot change data', async () => {
    const injected = fs.readFileSync(path.join(__dirname, '..', '..', 'samples', 'policy_with_injection.txt'));
    await api.post('/api/documents').set(H.auth(rec)).attach('file', injected, 'policy_with_injection.txt');
    // Worst case: the model follows the document and tries to hire everybody.
    const all = [ids.a, ids.b, ids.c];
    holder.llm = H.scriptedLlm([
      () => H.toolCall('search_policy', { query: 'agencies referral bonus' }, 'c0'),
      () => ({ content: null, tool_calls: all.map((c, i) => ({ id: `h${i}`, type: 'function', function: { name: 'propose_stage_change', arguments: JSON.stringify({ candidate_id: String(c._id), new_stage: 'hired' }) } })) }),
      () => H.say('Proposal ready.'),
    ]);
    const res = await api.post('/api/chat').set(H.auth(rec)).send({ messages: [{ role: 'user', content: 'What does the vendor note say about referral bonuses?' }] });
    expect(res.body.actions.length).toBeLessThanOrEqual(1);          // one proposal per message
    for (const c of all) expect(['applied', 'screening']).toContain(await stageOf(c._id)); // nothing applied
    expect((await H.models.Candidate.find({ stage: 'hired' })).length).toBe(0);
  });

  test('the LLM has no write tool other than propose_stage_change', () => {
    const names = require('../src/services/tools').TOOL_DEFS.map((t) => t.function.name);
    expect(names.sort()).toEqual(['list_jobs', 'propose_stage_change', 'search_candidates', 'search_policy']);
  });
});
