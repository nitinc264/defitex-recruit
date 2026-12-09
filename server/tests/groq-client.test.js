const { test, describe, before: beforeAll, after: afterAll, beforeEach, afterEach } = require('node:test');
const { expect } = require('expect');

// Exercises the REAL Groq client code (src/services/llm.js) and the whole stack over HTTP,
// against a local OpenAI-compatible server. Proves our request/response handling; it does
// NOT prove anything about Groq itself or the quality of a real model.
const http = require('http');
const request = require('supertest');
const config = require('../src/config');
const { createApp } = require('../src/app');
const H = require('./helpers');

let server, seen, api, token;
beforeAll(async () => {
  await H.connect();
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const payload = JSON.parse(body);
      seen.push({ auth: req.headers.authorization, payload });
      const toolMsg = payload.messages.find((m) => m.role === 'tool');
      const message = toolMsg
        ? { role: 'assistant', content: `Open jobs: ${JSON.parse(toolMsg.content).jobs.map((j) => `${j.title} [${j.ref}]`).join(', ')}` }
        : { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_jobs', arguments: '{"status":"open"}' } }] };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message }] }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  config.groqBaseUrl = `http://127.0.0.1:${server.address().port}/openai/v1`;
  config.groqKey = 'test-key';
  api = request(createApp()); // real groqChat, no injected fake
  token = await H.tokenFor(api, 'viewer');
});
beforeEach(async () => { await H.reset(); await H.seedBasics(); seen = []; });
afterAll(async () => { config.groqKey = ''; server.close(); await H.disconnect(); });

test('real client sends model, key and tool schemas; full tool loop works over HTTP', async () => {
  const res = await api.post('/api/chat').set(H.auth(token)).send({ messages: [{ role: 'user', content: 'Which jobs are open?' }] });
  expect(res.status).toBe(200);
  expect(res.body.reply).toBe('Open jobs: Backend Engineer [1]');
  expect(res.body.citations[0]).toMatchObject({ type: 'job', label: 'Backend Engineer' });

  expect(seen).toHaveLength(2);
  expect(seen[0].auth).toBe('Bearer test-key');
  expect(seen[0].payload.model).toBe(config.groqModel);
  expect(seen[0].payload.tools.map((t) => t.function.name)).toContain('search_candidates');
  expect(seen[0].payload.messages[0].role).toBe('system');
  const toolMsg = seen[1].payload.messages.find((m) => m.role === 'tool');
  expect(toolMsg.tool_call_id).toBe('c1');
  expect(toolMsg.content).toContain('Backend Engineer'); // live DB data went back to the model
});

test('provider failure surfaces as a clean 502, no crash or key leak', async () => {
  config.groqBaseUrl = 'http://127.0.0.1:1/unreachable';
  const res = await api.post('/api/chat').set(H.auth(token)).send({ messages: [{ role: 'user', content: 'hi' }] });
  expect(res.status).toBe(502);
  expect(res.body.error).toMatch(/Could not reach the AI provider/);
  expect(JSON.stringify(res.body)).not.toContain('test-key');
});
