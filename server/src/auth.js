const jwt = require('jsonwebtoken');
const config = require('./config');

function login(email, password) {
  const user = config.users.find(
    (u) => u.email.toLowerCase() === String(email || '').toLowerCase() && u.password === password
  );
  if (!user) return null;
  const { password: _omit, ...safe } = user;
  const token = jwt.sign(safe, config.jwtSecret, { expiresIn: '8h' });
  return { token, user: safe };
}

// Verifies the signed token on every request. The role comes from the token the
// server signed, never from anything the client sends in a body or header.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  try {
    req.user = jwt.verify(token, config.jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Your role (${req.user.role}) is not allowed to do this.` });
    }
    next();
  };
}

module.exports = { login, requireAuth, requireRole };
