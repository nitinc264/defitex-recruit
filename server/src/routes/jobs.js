const router = require('express').Router();
const mongoose = require('mongoose');
const { Job, Candidate } = require('../models');
const { requireRole } = require('../auth');
const { normalizeSkills } = require('../services/normalize');

const recruiter = requireRole('recruiter');

function pick(body) {
  const out = {};
  for (const k of ['title', 'department', 'location', 'status', 'description']) if (body[k] !== undefined) out[k] = body[k];
  if (body.requiredSkills !== undefined) {
    out.requiredSkills = normalizeSkills(Array.isArray(body.requiredSkills) ? body.requiredSkills.join(',') : body.requiredSkills);
  }
  return out;
}

router.get('/', async (req, res) => {
  const filter = req.query.status ? { status: String(req.query.status) } : {};
  const jobs = await Job.find(filter).sort({ createdAt: -1 }).lean();
  const counts = await Candidate.aggregate([{ $match: { job: { $ne: null } } }, { $group: { _id: '$job', n: { $sum: 1 } } }]);
  const byJob = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(jobs.map((j) => ({ ...j, candidateCount: byJob[String(j._id)] || 0 })));
});

router.post('/', recruiter, async (req, res) => {
  res.status(201).json(await Job.create(pick(req.body)));
});

router.put('/:id', recruiter, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid job id.' });
  const job = await Job.findByIdAndUpdate(req.params.id, { $set: pick(req.body) }, { returnDocument: 'after', runValidators: true });
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  res.json(job);
});

router.delete('/:id', recruiter, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid job id.' });
  const job = await Job.findByIdAndDelete(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  // Candidates stay; they just lose the link. Bump version so pending actions go stale.
  await Candidate.updateMany({ job: job._id }, { $set: { job: null }, $inc: { version: 1 } });
  res.json({ ok: true });
});

module.exports = router;
