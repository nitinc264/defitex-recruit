// Lightweight retrieval: extract -> chunk -> BM25-style keyword ranking. No vector DB.
const STOPWORDS = new Set(
  'a an and are as at be by for from has have how i in is it its of on or our that the their there this to was we what when which who will with you your do does can should must about say says policy policies recruitment hiring'.split(' ')
);

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

// Very small stemmer so "interviews" matches "interview" and "joining" matches "join".
function stem(t) {
  return t.replace(/(ing|ed|es|s)$/, (m, _s, offset) => (offset >= 3 ? '' : m));
}

async function extractText(buffer, filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) {
    const pdfParse = require('pdf-parse/lib/pdf-parse.js'); // avoids the package's debug-mode index.js
    // The pdf.js bundled in pdf-parse occasionally throws a spurious "bad XRef entry" on
    // valid files (seen ~2-5% of runs on Node 22). v1.10.88 was the most reliable in our
    // repeated runs, and parsing is idempotent, so retry a few times before giving up.
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return (await pdfParse(Buffer.from(buffer), { version: 'v1.10.88' })).text;
      } catch (e) {
        if (attempt === 3) throw Object.assign(new Error('This PDF could not be read. Try exporting it again or upload a .txt/.md version.'), { status: 422 });
      }
    }
  }
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return buffer.toString('utf8');
  throw new Error('Unsupported file type. Upload a .pdf, .txt or .md file.');
}

// Paragraph-aware chunks of ~maxChars with a small overlap so a rule that straddles a
// boundary still appears whole in at least one chunk.
function chunkText(text, maxChars = 900, overlap = 120) {
  const raw = text.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Keep a markdown heading together with the paragraph that follows it, otherwise the
  // heading ends up at the tail of the previous chunk and retrieval ranks the wrong text.
  const paragraphs = [];
  let heading = '';
  for (const p of raw) {
    if (/^#{1,6}\s/.test(p)) heading += (heading ? ' ' : '') + p;
    else { paragraphs.push(heading ? heading.trim() + '\n' + p : p); heading = ''; }
  }
  if (heading) paragraphs.push(heading.trim());
  const chunks = [];
  let current = '';
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
  };
  for (const p of paragraphs) {
    if (/^#{1,6}\s/.test(p) && current.trim()) {
      flush(); // new section -> new chunk, no overlap from the previous section
      current = '';
    } else if (current && current.length + p.length + 1 > maxChars) {
      flush();
      current = current.slice(-overlap).replace(/^\S*\s/, '') + ' ';
    }
    if (p.length > maxChars) {
      // very long paragraph: hard-split on sentence-ish boundaries
      for (const piece of p.match(new RegExp(`.{1,${maxChars}}(\\s|$)`, 'g')) || [p]) {
        if (current.length + piece.length > maxChars) { flush(); current = ''; }
        current += piece;
      }
    } else {
      current += (current ? (p.includes('\n') ? '\n' : ' ') : '') + p;
    }
  }
  flush();
  return chunks;
}

/**
 * BM25 over the given chunks [{text, ...}]. Returns top-k with score > 0 and
 * at least one query term matched. Empty array means "no evidence".
 */
function rankChunks(query, chunks, k = 4) {
  const qTerms = [...new Set(tokenize(query))];
  if (!qTerms.length || !chunks.length) return [];
  // Field weighting: words in a section heading count 4x (1 + 3 extra) versus body text, so a
  // question about "interviews" prefers the section titled "Interview Process".
  const docs = chunks.map((c) => {
    const head = /^#{1,6}[^\n]*/.exec(c.text);
    const headTokens = head ? tokenize(head[0]) : [];
    return tokenize(c.text).concat(headTokens, headTokens, headTokens);
  });
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = {};
  for (const d of docs) for (const t of new Set(d)) df[t] = (df[t] || 0) + 1;
  const N = docs.length;
  const k1 = 1.4, b = 0.75;

  const scored = chunks.map((chunk, i) => {
    const tf = {};
    for (const t of docs[i]) tf[t] = (tf[t] || 0) + 1;
    let score = 0;
    for (const t of qTerms) {
      if (!tf[t]) continue;
      const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
      score += (idf * tf[t] * (k1 + 1)) / (tf[t] + k1 * (1 - b + (b * docs[i].length) / avgLen));
    }
    return { chunk, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}

module.exports = { extractText, chunkText, rankChunks, tokenize };
