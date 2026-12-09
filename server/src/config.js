require('dotenv').config({ quiet: true });

module.exports = {
  port: process.env.PORT || 4000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/defitex_recruit',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret',
  groqKey: process.env.GROQ_API_KEY || '',
  groqBaseUrl: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  // Two fixed demo users. Deliberately simple: the point is server-side role checks.
  users: [
    {
      id: 'u-recruiter',
      role: 'recruiter',
      name: 'Riya Recruiter',
      email: process.env.RECRUITER_EMAIL || 'recruiter@defitex.test',
      password: process.env.RECRUITER_PASSWORD || 'recruiter123',
    },
    {
      id: 'u-viewer',
      role: 'viewer',
      name: 'Vikram Viewer',
      email: process.env.VIEWER_EMAIL || 'viewer@defitex.test',
      password: process.env.VIEWER_PASSWORD || 'viewer123',
    },
  ],
};
