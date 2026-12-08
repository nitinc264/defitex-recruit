// Small, readable normalisers shared by CSV import and the chatbot's tool filters.

const SKILL_ALIASES = {
  js: 'JavaScript', javascript: 'JavaScript', 'java script': 'JavaScript',
  ts: 'TypeScript', typescript: 'TypeScript',
  py: 'Python', python: 'Python', python3: 'Python',
  node: 'Node.js', nodejs: 'Node.js', 'node.js': 'Node.js', 'node js': 'Node.js',
  react: 'React', reactjs: 'React', 'react.js': 'React',
  mongo: 'MongoDB', mongodb: 'MongoDB',
  postgres: 'PostgreSQL', postgresql: 'PostgreSQL', psql: 'PostgreSQL',
  sql: 'SQL', java: 'Java', docker: 'Docker', aws: 'AWS', git: 'Git',
  express: 'Express', expressjs: 'Express', 'express.js': 'Express',
  tailwind: 'Tailwind CSS', 'tailwind css': 'Tailwind CSS',
  html: 'HTML', css: 'CSS', ml: 'Machine Learning', 'machine learning': 'Machine Learning',
  llm: 'LLM', rag: 'RAG', kubernetes: 'Kubernetes', k8s: 'Kubernetes',
};

function titleCase(s) {
  return s
    .toLowerCase()
    .replace(/(^|[\s\-'])([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

function normalizeName(raw) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return s ? titleCase(s) : '';
}

function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function normalizeSkill(raw) {
  const key = String(raw).trim().toLowerCase();
  if (!key) return '';
  return SKILL_ALIASES[key] || titleCase(key);
}

function normalizeSkills(raw) {
  const parts = String(raw ?? '').split(/[,;|/]+/);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const skill = normalizeSkill(p);
    if (skill && !seen.has(skill)) {
      seen.add(skill);
      out.push(skill);
    }
  }
  return out;
}

// "5 yrs", "3.5", "2 years", "fresher" -> number. Returns {value} or {missing} or {invalid}.
function parseExperience(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || ['n/a', 'na', 'null', '-', 'none'].includes(s)) return { missing: true };
  if (/fresher|entry/.test(s)) return { value: 0 };
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(?:\+|y|yr|yrs|year|years)?$/);
  if (!m) return { invalid: true };
  const value = Number(m[1]);
  return value >= 0 && value <= 50 ? { value } : { invalid: true };
}

// "immediate", "15 days", "2 weeks", "1 month", "30" -> days.
function parseNoticePeriod(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || ['n/a', 'na', 'null', '-', 'none'].includes(s)) return { missing: true };
  if (/immediate|now|serving.*0/.test(s)) return { value: 0 };
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(d|day|days|w|wk|wks|week|weeks|m|mo|month|months)?$/);
  if (!m) return { invalid: true };
  const n = Number(m[1]);
  const unit = m[2] || 'd';
  const days = unit.startsWith('w') ? n * 7 : unit.startsWith('m') ? n * 30 : n;
  return days >= 0 && days <= 365 ? { value: Math.round(days) } : { invalid: true };
}

module.exports = {
  normalizeName, normalizeEmail, isValidEmail, normalizeSkill, normalizeSkills,
  parseExperience, parseNoticePeriod, titleCase,
};
