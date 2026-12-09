const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

const fs = require('fs');
const path = require('path');
const { cleanCsv } = require('../src/services/csv');
const N = require('../src/services/normalize');
const H = require('./helpers');

const messy = fs.readFileSync(path.join(__dirname, '..', '..', 'samples', 'candidates_messy.csv'), 'utf8');
const jobs = ['Frontend Developer', 'Data Analyst', 'AI Engineer Intern', 'Backend Engineer', 'DevOps Engineer'].map((title, i) => ({ _id: `job${i}`, title }));
const find = (summary, label) => summary.rows.find((r) => r.label.toLowerCase().includes(label));

describe('normalisers', () => {
  test('notice period and experience formats', () => {
    expect(N.parseNoticePeriod('Immediate')).toEqual({ value: 0 });
    expect(N.parseNoticePeriod('2 months')).toEqual({ value: 60 });
    expect(N.parseNoticePeriod('3 weeks')).toEqual({ value: 21 });
    expect(N.parseNoticePeriod('serving notice')).toEqual({ invalid: true });
    expect(N.parseExperience('3 yrs')).toEqual({ value: 3 });
    expect(N.parseExperience('fresher')).toEqual({ value: 0 });
    expect(N.parseExperience('-3')).toEqual({ invalid: true });
  });
  test('skills are aliased and de-duplicated', () => {
    expect(N.normalizeSkills('js; REACT|node, react, ,K8s')).toEqual(['JavaScript', 'React', 'Node.js', 'Kubernetes']);
  });
});

describe('cleanCsv on the messy sample', () => {
  const { valid, summary } = cleanCsv(messy, jobs, new Set(['aarav.sharma@example.com']));

  test('cleans formatting', () => {
    const riya = valid.find((c) => c.email === 'riya.kapoor@example.com');
    expect(riya).toMatchObject({ name: 'Riya Kapoor', skills: ['JavaScript', 'React', 'Node.js'], experienceYears: 3, noticePeriodDays: 0, stage: 'screening' });
    expect(valid.find((c) => c.email === 'tara.menon@example.com').skills).toEqual(['React']);
    expect(valid.find((c) => c.name === "Leena D'Souza").noticePeriodDays).toBe(21);
  });

  test('rejects invalid records with a reason', () => {
    for (const [who, why] of [['harsh', /Invalid email/], ['nisha', /Invalid email/], ['manav', /Missing email/], ['omkar', /experience/], ['faisal', /experience/], ['gauri', /notice/]]) {
      const r = find(summary, who) || summary.rows.find((x) => x.label.toLowerCase().includes(who));
      expect(r.status).toBe('rejected');
      expect(r.reasons[0]).toMatch(why);
    }
    expect(summary.rows.some((r) => r.status === 'rejected' && r.reasons[0] === 'Missing name')).toBe(true);
  });

  test('handles duplicates inside the file and already in the database', () => {
    expect(summary.rows.filter((r) => r.status === 'duplicate').map((r) => r.reasons[0])).toEqual(
      expect.arrayContaining(['Duplicate of an earlier row in this file', 'Email already exists in the database'])
    );
    expect(valid.filter((c) => c.email === 'sameer.ali@example.com')).toHaveLength(1);
  });

  test('keeps missing optional values with warnings; unknown job/stage handled', () => {
    const zoya = valid.find((c) => c.email === 'zoya.khan@example.com');
    expect(zoya.noticePeriodDays).toBeNull();
    expect(find(summary, 'zoya').reasons).toEqual(expect.arrayContaining(['No skills listed', 'Notice period missing']));
    expect(find(summary, 'dev malhotra').reasons.join()).toMatch(/Product Manager/);
    expect(valid.find((c) => c.email === 'kabir.anand@example.com').stage).toBe('applied');
  });

  test('summary counts add up and blank rows are skipped', () => {
    expect(summary.imported + summary.rejected + summary.duplicates).toBe(summary.totalRows);
    expect(summary.imported).toBe(valid.length);
    expect(summary.totalRows).toBe(18); // 19 data lines minus the all-comma blank row
  });
});

describe('CSV import endpoint', () => {
  let api, rec, viewer;
  beforeAll(async () => { await H.connect(); ({ api } = H.makeApi()); rec = await H.tokenFor(api, 'recruiter'); viewer = await H.tokenFor(api, 'viewer'); });
  beforeEach(H.reset);
  afterAll(H.disconnect);

  test('imports valid rows into MongoDB, links jobs, returns summary; re-import creates no duplicates', async () => {
    await H.models.Job.insertMany(jobs.map((j) => ({ title: j.title })));
    const first = await api.post('/api/import').set(H.auth(rec)).attach('file', Buffer.from(messy), 'candidates_messy.csv');
    expect(first.status).toBe(200);
    expect(first.body.imported).toBeGreaterThan(5);
    expect(await H.models.Candidate.countDocuments()).toBe(first.body.imported);
    const riya = await H.models.Candidate.findOne({ email: 'riya.kapoor@example.com' }).populate('job');
    expect(riya.job.title).toBe('Frontend Developer');

    const second = await api.post('/api/import').set(H.auth(rec)).attach('file', Buffer.from(messy), 'candidates_messy.csv');
    expect(second.body.imported).toBe(0);
    expect(await H.models.Candidate.countDocuments()).toBe(first.body.imported);
  });

  test('viewer cannot import; non-csv rejected', async () => {
    expect((await api.post('/api/import').set(H.auth(viewer)).attach('file', Buffer.from('a'), 'x.csv')).status).toBe(403);
    expect((await api.post('/api/import').set(H.auth(rec)).attach('file', Buffer.from('a'), 'x.txt')).status).toBe(400);
  });
});
