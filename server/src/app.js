require('express-async-errors'); // Express 4 does not catch rejected promises on its own
const express = require('express');
const cors = require('cors');
const { login, requireAuth } = require('./auth');
const { groqChat } = require('./services/llm');

function createApp({ llm = groqChat } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.post('/api/auth/login', (req, res) => {
    const result = login(req.body?.email, req.body?.password);
    if (!result) return res.status(401).json({ error: 'Wrong email or password.' });
    res.json(result);
  });

  app.use('/api', requireAuth); // everything below needs a valid token
  app.get('/api/me', (req, res) => res.json({ user: req.user }));
  app.use('/api/jobs', require('./routes/jobs'));
  app.use('/api/candidates', require('./routes/candidates'));
  app.use('/api/import', require('./routes/import'));
  app.use('/api/documents', require('./routes/documents'));
  app.use('/api/actions', require('./routes/actions'));
  app.post('/api/chat', require('./routes/chat')(llm));

  // One error handler: turns known failures into clear messages instead of stack traces.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || 500;
    let message = err.message;
    if (err.name === 'ValidationError') { status = 400; message = Object.values(err.errors).map((e) => e.message).join(' '); }
    else if (err.code === 11000) { status = 409; message = 'A candidate with that email already exists.'; }
    else if (err.name === 'MulterError') { status = 400; message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 2 MB).' : err.message; }
    else if (err.name === 'CastError') { status = 400; message = 'Invalid value for ' + err.path + '.'; }
    else if (status === 500) { console.error(err); message = 'Something went wrong on the server.'; }
    res.status(status).json({ error: message });
  });
  return app;
}

module.exports = { createApp };
