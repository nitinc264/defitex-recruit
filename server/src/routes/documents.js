const router = require('express').Router();
const mongoose = require('mongoose');
const multer = require('multer');
const { PolicyDocument, Chunk } = require('../models');
const { requireRole } = require('../auth');
const { extractText, chunkText } = require('../services/rag');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

async function ingest(buffer, filename, uploadedBy) {
  const text = await extractText(buffer, filename);
  const pieces = chunkText(text);
  if (!pieces.length) throw Object.assign(new Error('No readable text found. Scanned PDFs are not supported.'), { status: 422 });
  const doc = await PolicyDocument.create({ filename, chunkCount: pieces.length, uploadedBy });
  await Chunk.insertMany(pieces.map((t, i) => ({ document: doc._id, filename, index: i, text: t })));
  return doc;
}

router.get('/', async (req, res) => {
  res.json(await PolicyDocument.find().sort({ createdAt: -1 }).lean());
});

router.post('/', requireRole('recruiter'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a .pdf, .txt or .md file.' });
  try {
    res.status(201).json(await ingest(req.file.buffer, req.file.originalname, req.user.id));
  } catch (e) {
    if (/Unsupported/.test(e.message)) e.status = 415;
    throw e;
  }
});

router.delete('/:id', requireRole('recruiter'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid document id.' });
  const doc = await PolicyDocument.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  await Chunk.deleteMany({ document: doc._id });
  res.json({ ok: true });
});

module.exports = router;
module.exports.ingest = ingest;
