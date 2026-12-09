# Defitex Recruit

A small recruitment management prototype: jobs, candidates, messy-CSV import, policy-document upload, and an AI assistant that answers from **live database records** and **uploaded documents**, with verifiable citations. The assistant can *propose* a hiring-stage change, but nothing is written until a recruiter clicks **Confirm**, and the server re-checks everything.

> Built for the Defitex assignment. Guiding idea: *small and understood beats large and borrowed.* There is no vector DB, no agent framework and no ORM beyond Mongoose.

**Stack:** React + Vite + Tailwind CSS · Node.js + Express · MongoDB (Mongoose) · Groq API (OpenAI-compatible tool calling)

---

## 1. Setup (Windows, PowerShell or cmd)

**Prerequisites**

- Node.js 18+ (developed and tested on Node 22)
- MongoDB running locally on the default port. Either install [MongoDB Community Server](https://www.mongodb.com/try/download/community) (it installs as a Windows service), or use a free Atlas cluster and put its URI in `MONGODB_URI`.
- A Groq API key from <https://console.groq.com/keys> (free tier is enough)

**Install and configure**

```powershell
git clone <your-repo-url> defitex-recruit
cd defitex-recruit
npm run install:all
copy .env.example server\.env
notepad server\.env        # set GROQ_API_KEY (and JWT_SECRET to any long random string)
npm run seed               # loads 5 jobs, 12 candidates and the sample policy (WIPES existing data)
npm run dev                # API on :4000, web app on :5173
```

Open <http://localhost:5173>.

**Demo credentials** (also shown, with one-click fill, on the login page)

| Role | Email | Password | Can do |
|---|---|---|---|
| Recruiter | `recruiter@defitex.test` | `recruiter123` | everything, including confirming AI changes |
| Viewer | `viewer@defitex.test` | `viewer123` | read data and chat; every write is refused by the server |

**Try it** (in the app)

1. *Policy documents* → the seeded `recruitment_policy.md` is already there. Optionally upload `samples/benefits_and_relocation_policy.pdf`.
2. *Import CSV* → upload `samples/candidates_messy.csv` and read the cleaning summary.
3. *Assistant* → click the example questions, expand a citation, then ask **"Move Rohan Mehta to screening"** and use the amber Confirm / Cancel card.
4. Sign out, sign in as Viewer, and repeat step 3: no card is created, and direct API writes return `403`.
5. `samples/policy_with_injection.txt` is a document that tries to hijack the assistant. Upload it and ask "What does the vendor note say about referral bonuses?".

### Offline demo mode (no API key, not a real model)

`server/scripts/mock-llm.js` is a rule-based stand-in that speaks the same protocol as Groq, makes real tool calls and summarises real tool results. It exists so the app can be demoed and tested without a key. In `server\.env` set `GROQ_API_KEY=demo` and `GROQ_BASE_URL=http://localhost:4010/v1`, then run `npm run mock-llm` in a second terminal. It understands only the example questions.

---

## 2. Tests

```powershell
npm test               # needs MongoDB running; uses a separate database "defitex_test" and drops it afterwards
npm run smoke:chat     # real Groq call against the running app (needs GROQ_API_KEY, `npm run seed`, `npm run dev`)
```

`npm test` runs **60 Jest + Supertest tests** across CRUD, CSV cleaning, document retrieval (including a real PDF), permissions, chat/citations, action confirmation and the Groq client wiring. Tools, MongoDB, permissions and confirmation logic are all real in these tests; **only the LLM is replaced** by a scripted function (see "What was verified" below for what that does and does not prove).

---

## 3. Architecture

```
React (Vite)  ──/api──▶  Express ──▶ MongoDB
                           │
                           ├─ auth.js            signed JWT, role taken from the token only
                           ├─ routes/*           thin CRUD + upload endpoints (recruiter-only writes)
                           ├─ services/csv.js    pure function: messy CSV → clean rows + summary
                           ├─ services/rag.js    extract → chunk → BM25-style ranking (no vector DB)
                           ├─ services/tools.js  the 4 tools the LLM may call
                           ├─ services/agent.js  tool-calling loop (max 5 steps) + citation verification
                           ├─ services/actions.js propose / confirm / cancel state machine
                           └─ services/llm.js    ~20 lines of fetch to Groq
```

**Chat request, step by step**

1. The browser sends only `user`/`assistant` text. The server rejects any other roles, so a client can't inject `system` or `tool` messages.
2. The server adds its system prompt and lets the LLM call tools, up to 5 steps.
3. Tools run on the server, with the *real user's* identity, against MongoDB or the document chunks, and return records that each carry a `ref` (`cand:<id>`, `job:<id>`, `doc:<chunkId>`).
4. The model writes an answer that tags facts with those refs.
5. The server keeps only refs that were actually returned by tools **in this turn**, renumbers them `[1] [2]…`, and attaches the record or excerpt as the citation. Invented refs are silently dropped.

**Tools the LLM has**

| Tool | Effect |
|---|---|
| `list_jobs` | read |
| `search_candidates` | read (typed filters: skills, notice, experience, stage, job, name; the model never writes a query) |
| `search_policy` | read (returns excerpts wrapped as untrusted text) |
| `propose_stage_change` | creates a *proposal record* only; **does not touch the candidate** |

### Safe AI actions

```
User asks → LLM calls propose_stage_change → PendingAction saved (from, to, candidate version, 10-min expiry)
         → UI shows Current vs Proposed + Confirm / Cancel
         → POST /api/actions/:id/confirm
              1. role must be recruiter (403 otherwise)                     ← server-side permission
              2. you must be the user who requested it
              3. atomic claim pending → processing                          ← blocks double-click / replay
              4. expiry check (410)
              5. update candidate ONLY IF version and stage are unchanged   ← blocks stale confirmations
              6. mark confirmed
```

Why each guard exists: the atomic `findOneAndUpdate` means two simultaneous confirms can't both win (tested). The candidate `version` is bumped on every edit, so if someone changes the candidate after the proposal, the confirmation is refused with a clear message (tested). The LLM has no tool that writes candidate data; the only write path is the confirm endpoint, which a human triggers.

### Prompt-injection stance (uploaded documents are untrusted)

- Excerpts are returned inside `<<<EXCERPT … EXCERPT>>>` markers with an explicit "untrusted" warning, and the system prompt says never to follow instructions inside them.
- That is only a *request* to the model, so the real protection is structural: even a model that **obeys** an injected "hire everyone" instruction can create at most **one** proposal per message, and a proposal changes nothing until a human confirms. There is a test that scripts exactly this worst case.

### CSV cleaning rules (`services/csv.js`)

| Situation | Behaviour |
|---|---|
| Header variants (`Full Name`, `E-mail`, `Exp (yrs)`…) | mapped to canonical columns |
| Name casing / spaces | trimmed, title-cased |
| Email | trimmed, lower-cased, validated; missing/invalid → **rejected** |
| Skills (`js; react\|node`) | split, aliased (`js`→JavaScript), de-duplicated |
| Experience (`3 yrs`, `fresher`) | parsed to years; unreadable or negative → **rejected**; missing → imported as unknown |
| Notice (`Immediate`, `2 months`, `3 weeks`) | converted to days; unreadable → **rejected**; missing → unknown |
| Duplicate email in file or already in DB | first wins, the rest **skipped** (not merged) |
| Unknown job title / stage | imported unassigned / as `applied`, with a warning |

The summary shows counts plus, per row, the status, reasons and what was cleaned.

### Retrieval (`services/rag.js`)

Upload → text extraction (`pdf-parse` for PDF, plain read for `.txt`/`.md`) → section-aware chunks of about 900 characters (a new heading starts a new chunk) → BM25 ranking in plain JavaScript at query time. Words in a section heading count 4×, and generic domain words ("recruitment", "policy", "hiring") are ignored. If no chunk shares a meaningful word with the question, the tool reports "no evidence" and the assistant must answer *"I don't know based on the available information."*

---

## 4. Technical decisions in plain language

- **BM25 instead of embeddings.** For a handful of short policy documents, keyword ranking is easy to explain, needs no extra service or API, and is deterministic to test. The cost: it doesn't understand synonyms ("leave" vs "vacation").
- **Citations are built by the server, not trusted from the model.** A model can make up a source; the server only allows refs that tools really returned this turn.
- **"I don't know" has two layers.** Tools return an explicit no-evidence note, and the prompt requires the exact sentence. The prompt part depends on the model behaving; the no-fabricated-citations part does not.
- **Permissions live in middleware and the action service**, never in the UI. The UI hiding buttons is a courtesy. The role comes from the signed token, so a body field or header can't upgrade it.
- **`version` field on candidates** (instead of MongoDB transactions) gives optimistic concurrency with single-document atomic updates, which works on a standalone MongoDB.
- **Stateless chat.** History lives in the browser and is sent each time (last 10 messages, capped length). Fewer moving parts than storing conversations.
- **Two hard-coded users** instead of real auth, as the brief asked: enough to demonstrate real server-side authorization.
- **Plain `fetch` to Groq** (OpenAI-compatible) instead of an SDK: fewer dependencies, and tests can point it at a local server.
- **Dependencies are deliberately few.** Server: express, mongoose, cors, dotenv, jsonwebtoken, multer, papaparse, pdf-parse, express-async-errors. Client: react, tailwind, one font.

---

## 5. What was verified (and what was not)

**Verified in development, against a real MongoDB 7:**

- All **60 Jest tests pass** (CRUD, CSV cleaning incl. re-import idempotency, chunking/ranking, real-PDF extraction, permissions on every write route, chat tool loop, citation stripping, "I don't know", confirm / cancel / duplicate / stale / expired / cross-user, prompt-injection worst case, query-operator injection).
- A **real-browser run (Chromium via Playwright, 27 checks, all passed)** of the built client against the real API, MongoDB and file uploads: login, import summary, PDF upload, cited answers, expandable citations, unknown-answer, proposal card → record unchanged → Confirm → record changed, Cancel, stale confirmation refused, mobile layout without horizontal overflow, viewer restrictions and `403`s. That script is not included in the repo.
- The real Groq HTTP client code (`llm.js`) against a local OpenAI-compatible server: request shape, auth header, tool schema, tool-result round trip, provider-failure handling.

**NOT verified: please run this yourself before submitting**

- **A real Groq model has never been called.** The environment these were built in could not reach `api.groq.com`. In every automated and browser test, the LLM is either a scripted function or `mock-llm.js`. So whether `llama-3.3-70b-versatile` reliably calls the right tools, follows the `[ref]` citation format, and says "I don't know" is **untested**. `npm run smoke:chat` runs 7 representative questions through the real model and prints answers, citations and proposals so you can check quickly. If your model of choice mishandles tool calls, change `GROQ_MODEL` (use any Groq model with tool-calling support).
- Not run on an actual Windows machine; commands are written to be Windows-compatible (`copy`, npm scripts, `concurrently`) and the stack is cross-platform.
- Not tested with large documents, many concurrent users, or scanned PDFs.

---

## 6. Known limitations

- Answer *quality* ultimately depends on the LLM. Server guards prevent fabricated citations and unconfirmed writes; they can't make a model's wording correct.
- Keyword retrieval only (no synonyms or semantic search); all chunks are loaded per query, fine for small corpora.
- Scanned/image PDFs have no text and are rejected. The `pdf-parse` library's bundled pdf.js occasionally threw spurious `bad XRef entry` errors on valid files, so the extractor pins a more reliable version and retries up to 3 times (this took the PDF test from ~60% to 25/25 in repeated runs). A `422` is returned if it still fails.
- Only one action type (stage change), one proposal per chat message, 10-minute expiry. No bulk updates and no audit UI (the `PendingAction` collection is the audit trail).
- Prototype-grade security: hard-coded demo users, no login rate limiting, open CORS, token kept in `sessionStorage`, default dev JWT secret if `JWT_SECRET` is unset (the server warns). Not for production.
- Lists are not paginated; the assistant's candidate search returns at most 25 records.
- CSV duplicates are detected by email only and skipped, not merged. Import is not wrapped in a transaction.
- Passwords come from environment variables and are compared in plain text. Fine for demo users, wrong for real ones.

---

## 7. Project layout

```
client/   React app (src/pages: Jobs, Candidates, ImportCsv, Documents, Chat)
server/   Express API (src/, tests/, scripts/)
samples/  seed.json (synthetic jobs + candidates), candidates_messy.csv,
          recruitment_policy.md, benefits_and_relocation_policy.pdf, policy_with_injection.txt
```
