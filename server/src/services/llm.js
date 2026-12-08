const config = require('../config');

// Thin wrapper over Groq's OpenAI-compatible chat endpoint. The agent receives this as a
// plain function, so tests can swap in a scripted stand-in without touching the network.
async function groqChat({ messages, tools }) {
  if (!config.groqKey) {
    const e = new Error('The AI assistant is not configured. Set GROQ_API_KEY in server/.env.');
    e.status = 503;
    throw e;
  }
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.groqKey}` },
    body: JSON.stringify({ model: config.groqModel, messages, tools, tool_choice: 'auto', temperature: 0.1 }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const e = new Error(`AI provider error (${res.status}). ${body.slice(0, 200)}`);
    e.status = 502;
    throw e;
  }
  return res.json();
}

module.exports = { groqChat };
