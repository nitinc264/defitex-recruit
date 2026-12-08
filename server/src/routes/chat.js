const { runAgent } = require('../services/agent');

// Factory so the LLM function can be injected (real Groq in prod, scripted in tests).
module.exports = (llm) => async (req, res) => {
  const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
  // Accept only plain user/assistant text from the client. A client can never inject
  // "system" or "tool" messages, and history is capped.
  const messages = incoming
    .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Send a message to the assistant.' });
  }
  res.json(await runAgent({ messages, user: req.user, llm }));
};
