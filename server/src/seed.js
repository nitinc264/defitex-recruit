// Loads synthetic jobs, candidates and the sample policy. Usage: npm run seed
// WARNING: wipes jobs, candidates, documents and pending actions first.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const config = require('./config');
const { Job, Candidate, PolicyDocument, Chunk, PendingAction } = require('./models');
const { ingest } = require('./routes/documents');

async function seed() {
  const samples = path.join(__dirname, '..', '..', 'samples');
  const data = JSON.parse(fs.readFileSync(path.join(samples, 'seed.json'), 'utf8'));
  await Promise.all([Job.deleteMany({}), Candidate.deleteMany({}), PolicyDocument.deleteMany({}), Chunk.deleteMany({}), PendingAction.deleteMany({})]);
  const jobs = await Job.insertMany(data.jobs);
  const byTitle = Object.fromEntries(jobs.map((j) => [j.title, j._id]));
  await Candidate.insertMany(data.candidates.map((c) => ({ ...c, job: byTitle[c.job] || null })));
  const policy = 'recruitment_policy.md';
  await ingest(fs.readFileSync(path.join(samples, policy)), policy, 'seed');
  return { jobs: jobs.length, candidates: data.candidates.length };
}

module.exports = { seed };

if (require.main === module) {
  mongoose.connect(config.mongoUri)
    .then(seed)
    .then((r) => console.log(`Seeded ${r.jobs} jobs, ${r.candidates} candidates and the sample policy.`))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
