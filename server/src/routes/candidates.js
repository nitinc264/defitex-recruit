const router = require('express').Router();
const mongoose = require('mongoose');
const { Candidate } = require('../models');
const { requireRole } = require('../auth');
const N = require('../services/normalize');

const recruiter = requireRole('recruiter');
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whitelist + normalise. Anything not listed here (e.g. version, _id) cannot be set by clients.
function pick(body) {
  const out = {};
  if (body.name !== undefined) out.name = N.normalizeName(body.name);
  if (body.email !== undefined) out.email = N.normalizeEmail(body.email);
  if (body.skills !== undefined) out.skills = N.normalizeSkills(Array.isArray(body.skills) ? body.skills.join(',') : body.skills);
  for (const k of ['experienceYears', 'noticePeriodDays']) {
    if (body[k] !== undefined) out[k] = body[k] === '' || body[k] === null ? null : Number(body[k]);
  }
  if (body.stage !== undefined) out.stage = body.stage;
  if (body.job !== undefined) out.job = body.job || null;
  return out;
}

router.get('/', async (req, res) => {
  const filter = {};
  if (req.query.stage) filter.stage = String(req.query.stage); // String(): blocks ?stage[$ne]=x operator injection
  if (req.query.job && mongoose.isValidObjectId(String(req.query.job))) filter.job = String(req.query.job);
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { skills: rx }];
  }
  res.json(await Candidate.find(filter).populate('job', 'title').sort({ createdAt: -1 }).lean());
});

router.post('/', recruiter, async (req, res) => {
  const data = pick(req.body);
  if (data.email && !N.isValidEmail(data.email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const c = await Candidate.create(data);
  res.status(201).json(await c.populate('job', 'title'));
});

router.put('/:id', recruiter, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid candidate id.' });
  const data = pick(req.body);
  if (data.email && !N.isValidEmail(data.email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const c = await Candidate.findByIdAndUpdate(req.params.id, { $set: data, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true }).populate('job', 'title');
  if (!c) return res.status(404).json({ error: 'Candidate not found.' });
  res.json(c);
});

router.delete('/:id', recruiter, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid candidate id.' });
  const c = await Candidate.findByIdAndDelete(req.params.id);
  if (!c) return res.status(404).json({ error: 'Candidate not found.' });
  res.json({ ok: true });
});

module.exports = router;
