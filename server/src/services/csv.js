const Papa = require('papaparse');
const N = require('./normalize');
const { STAGES } = require('../models');

// Header aliases: messy files call the same column many things.
const HEADER_ALIASES = {
  name: 'name', fullname: 'name', candidate: 'name', candidatename: 'name',
  email: 'email', emailaddress: 'email', mail: 'email',
  skills: 'skills', skill: 'skills', skillset: 'skills', technologies: 'skills',
  experience: 'experience', exp: 'experience', experienceyears: 'experience', yearsofexperience: 'experience', yoe: 'experience', expyrs: 'experience', experienceyrs: 'experience', yrs: 'experience', years: 'experience',
  noticeperiod: 'notice', notice: 'notice', noticeperioddays: 'notice',
  job: 'job', jobtitle: 'job', position: 'job', role: 'job', appliedfor: 'job',
  stage: 'stage', status: 'stage',
};

function canonicalHeader(h) {
  const key = String(h).toLowerCase().replace(/[^a-z]/g, '');
  return HEADER_ALIASES[key] || null;
}

/**
 * Pure function: raw CSV text + existing jobs + emails already in the DB
 * -> { valid: [candidate docs], summary }. No database access, so it is easy to test.
 *
 * Rules (also listed in the README):
 *  - name and email are required; missing/invalid -> row rejected
 *  - experience / notice period: missing -> kept as empty (warning); unparseable -> rejected
 *  - duplicate email (inside file or already in DB) -> first one wins, later ones skipped
 *  - unknown job title -> imported unassigned (warning); unknown stage -> "applied" (warning)
 */
function cleanCsv(csvText, jobs = [], existingEmails = new Set()) {
  const parsed = Papa.parse(csvText.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => canonicalHeader(h) || `_ignored_${h}`,
  });

  const jobByTitle = new Map(jobs.map((j) => [j.title.trim().toLowerCase(), j]));
  const seen = new Set(existingEmails);
  const valid = [];
  const rows = [];
  let cleanedCells = 0;

  parsed.data.forEach((raw, i) => {
    const rowNo = i + 2; // +1 for header, +1 because humans count from 1
    const changes = [];
    const warnings = [];
    const reject = (reason) => rows.push({ row: rowNo, status: 'rejected', label: raw.name || raw.email || '(blank)', reasons: [reason], changes });

    // name
    const name = N.normalizeName(raw.name);
    if (!name) return reject('Missing name');
    if (name !== String(raw.name).trim()) changes.push(`name "${String(raw.name).trim()}" → "${name}"`);

    // email
    const email = N.normalizeEmail(raw.email);
    if (!email) return reject('Missing email');
    if (!N.isValidEmail(email)) return reject(`Invalid email "${email}"`);
    if (email !== String(raw.email).trim()) changes.push(`email lower-cased/trimmed`);

    // duplicates
    if (seen.has(email)) {
      const inDb = existingEmails.has(email);
      rows.push({
        row: rowNo, status: 'duplicate', label: name,
        reasons: [inDb ? 'Email already exists in the database' : 'Duplicate of an earlier row in this file'],
        changes: [],
      });
      return;
    }

    // skills
    const skills = N.normalizeSkills(raw.skills);
    if (String(raw.skills ?? '').trim() && skills.join(', ') !== String(raw.skills).trim()) changes.push(`skills → ${skills.join(', ')}`);
    if (!skills.length) warnings.push('No skills listed');

    // experience
    const exp = N.parseExperience(raw.experience);
    if (exp.invalid) return reject(`Unreadable experience "${raw.experience}"`);
    if (exp.missing) warnings.push('Experience missing');
    else if (String(exp.value) !== String(raw.experience).trim()) changes.push(`experience "${String(raw.experience).trim()}" → ${exp.value} yrs`);

    // notice period
    const notice = N.parseNoticePeriod(raw.notice);
    if (notice.invalid) return reject(`Unreadable notice period "${raw.notice}"`);
    if (notice.missing) warnings.push('Notice period missing');
    else if (String(notice.value) !== String(raw.notice).trim()) changes.push(`notice "${String(raw.notice).trim()}" → ${notice.value} days`);

    // job
    let job = null;
    const jobTitle = String(raw.job ?? '').trim();
    if (jobTitle) {
      job = jobByTitle.get(jobTitle.toLowerCase()) || null;
      if (!job) warnings.push(`No job titled "${jobTitle}" - left unassigned`);
    }

    // stage
    let stage = String(raw.stage ?? '').trim().toLowerCase();
    if (!stage) stage = 'applied';
    else if (!STAGES.includes(stage)) {
      warnings.push(`Unknown stage "${stage}" - set to applied`);
      stage = 'applied';
    }

    seen.add(email);
    cleanedCells += changes.length;
    valid.push({
      name, email, skills,
      experienceYears: exp.missing ? null : exp.value,
      noticePeriodDays: notice.missing ? null : notice.value,
      stage,
      job: job ? job._id : null,
    });
    rows.push({ row: rowNo, status: 'imported', label: name, reasons: warnings, changes });
  });

  const count = (s) => rows.filter((r) => r.status === s).length;
  return {
    valid,
    summary: {
      totalRows: rows.length,
      imported: count('imported'),
      rejected: count('rejected'),
      duplicates: count('duplicate'),
      cleanedCells,
      rows,
    },
  };
}

module.exports = { cleanCsv };
