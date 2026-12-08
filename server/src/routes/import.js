const router = require('express').Router();
const multer = require('multer');
const { Candidate, Job } = require('../models');
const { requireRole } = require('../auth');
const { cleanCsv } = require('../services/csv');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

router.post('/', requireRole('recruiter'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a CSV file to import.' });
  if (!/\.csv$/i.test(req.file.originalname)) return res.status(400).json({ error: 'The file must be a .csv.' });
  const [jobs, existing] = await Promise.all([Job.find().lean(), Candidate.distinct('email')]);
  const { valid, summary } = cleanCsv(req.file.buffer.toString('utf8'), jobs, new Set(existing));
  if (valid.length) await Candidate.insertMany(valid);
  res.json(summary);
});

module.exports = router;
