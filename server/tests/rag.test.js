const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

const fs = require('fs');
const path = require('path');
const { chunkText, rankChunks } = require('../src/services/rag');
const H = require('./helpers');

const policy = fs.readFileSync(path.join(__dirname, '..', '..', 'samples', 'recruitment_policy.md'));

describe('chunking and ranking (pure)', () => {
  const chunks = chunkText(policy.toString(), 400, 80).map((text, index) => ({ text, index }));

  test('splits into several bounded chunks', () => {
    expect(chunks.length).toBeGreaterThan(3);
    expect(Math.max(...chunks.map((c) => c.text.length))).toBeLessThan(700);
  });
  test('interview question retrieves the interview section', () => {
    const top = rankChunks('What does the policy say about interviews?', chunks, 2)[0].chunk.text;
    expect(top).toMatch(/two interview rounds/i);
  });
  test('eligibility question retrieves the eligibility section', () => {
    const top = rankChunks('eligibility criteria for shortlisting', chunks, 1)[0].chunk.text;
    expect(top).toMatch(/notice period of 30 days or less/i);
  });
  test('unrelated query returns no evidence', () => {
    expect(rankChunks('banana smoothie recipe', chunks)).toEqual([]);
    expect(rankChunks('the of and', chunks)).toEqual([]);
  });
});

describe('retrieval quality on representative recruitment questions (default chunking)', () => {
  const chunks = chunkText(policy.toString()).map((text, index) => ({ text, index }));
  for (const [query, expected] of [
    ['What does our recruitment policy say about interviews?', /## 2\. Interview Process/],
    ['Which candidates satisfy the eligibility criteria mentioned in the policy?', /## 3\. Eligibility Criteria/],
    ['What is the notice period rule?', /## 4\. Notice Period/],
    ['How long until an offer is sent?', /## 5\. Offers/],
    ['Can interviews be recorded?', /## 2\. Interview Process/],
  ]) {
    test(query, () => {
      expect(rankChunks(query, chunks, 1)[0].chunk.text).toMatch(expected);
    });
  }
});

describe('document upload + search_policy tool', () => {
  let api, rec, viewer;
  beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); viewer = await H.tokenFor(api, 'viewer'); });
  beforeEach(H.reset);
  afterAll(H.disconnect);

  test('recruiter uploads a policy; chunks are stored and listed', async () => {
    const res = await api.post('/api/documents').set(H.auth(rec)).attach('file', policy, 'recruitment_policy.md');
    expect(res.status).toBe(201);
    expect(await H.models.Chunk.countDocuments({ document: res.body._id })).toBe(res.body.chunkCount);
    expect((await api.get('/api/documents').set(H.auth(viewer))).body).toHaveLength(1);
  });

  test('rejects unsupported types, empty files and viewers', async () => {
    expect((await api.post('/api/documents').set(H.auth(rec)).attach('file', Buffer.from('x'), 'a.exe')).status).toBe(415);
    expect((await api.post('/api/documents').set(H.auth(rec)).attach('file', Buffer.from('   '), 'empty.txt')).status).toBe(422);
    expect((await api.post('/api/documents').set(H.auth(viewer)).attach('file', policy, 'p.md')).status).toBe(403);
  });

  test('search_policy returns cited excerpts, wrapped as untrusted, and empty for unrelated text', async () => {
    await api.post('/api/documents').set(H.auth(rec)).attach('file', policy, 'recruitment_policy.md');
    const { runTool } = require('../src/services/tools');
    const hit = await runTool('search_policy', { query: 'interview rounds scorecard' }, {});
    expect(hit.result.excerpts[0].text).toMatch(/^<<<EXCERPT/);
    expect(hit.result.warning).toMatch(/untrusted/i);
    expect(hit.sources[0]).toMatchObject({ type: 'document' });
    const miss = await runTool('search_policy', { query: 'parking reimbursement' }, {});
    expect(miss.result.excerpts).toEqual([]);
    expect(miss.result.note).toMatch(/I don't know based on the available information/);
  });

  test('deleting a document removes its chunks', async () => {
    const up = await api.post('/api/documents').set(H.auth(rec)).attach('file', policy, 'p.md');
    await api.delete(`/api/documents/${up.body._id}`).set(H.auth(rec));
    expect(await H.models.Chunk.countDocuments()).toBe(0);
  });
});

describe('PDF extraction', () => {
  const pdf = fs.readFileSync(path.join(__dirname, '..', '..', 'samples', 'benefits_and_relocation_policy.pdf'));
  let api, rec;
  beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); });
  beforeEach(H.reset);
  afterAll(H.disconnect);

  test('a real PDF upload is extracted, chunked and searchable', async () => {
    const res = await api.post('/api/documents').set(H.auth(rec)).attach('file', pdf, 'benefits_and_relocation_policy.pdf');
    expect(res.status).toBe(201);
    const { runTool } = require('../src/services/tools');
    const hit = await runTool('search_policy', { query: 'relocation allowance probation' }, {});
    expect(hit.result.excerpts[0].text).toMatch(/relocation allowance/i);
    expect(hit.result.excerpts[0].document).toBe('benefits_and_relocation_policy.pdf');
  });
});
