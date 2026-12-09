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
  // Minimal hand-built one-page PDF containing real text (no extra library needed in the test).
  function tinyPdf(text) {
    const stream = `BT /F1 12 Tf 50 700 Td (${text}) Tj ET`;
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let pdf = '%PDF-1.4\n'; const offsets = [];
    objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf);
  }
  let api, rec;
  beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); });
  beforeEach(H.reset);
  afterAll(H.disconnect);

  test('a PDF upload is extracted, chunked and searchable', async () => {
    const res = await api.post('/api/documents').set(H.auth(rec)).attach('file', tinyPdf('Relocation allowance is paid after probation'), 'relocation.pdf');
    expect(res.status).toBe(201);
    const { runTool } = require('../src/services/tools');
    const hit = await runTool('search_policy', { query: 'relocation allowance probation' }, {});
    expect(hit.result.excerpts[0].text).toMatch(/Relocation allowance/);
    expect(hit.result.excerpts[0].document).toBe('relocation.pdf');
  });
});
