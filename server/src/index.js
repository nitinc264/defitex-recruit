const mongoose = require('mongoose');
const config = require('./config');
const { createApp } = require('./app');

if (config.jwtSecret === 'dev-only-secret') console.warn('WARNING: JWT_SECRET is not set - using an insecure development secret.');

mongoose
  .connect(config.mongoUri)
  .then(() => {
    createApp().listen(config.port, () => console.log(`API listening on http://localhost:${config.port}`));
  })
  .catch((e) => {
    console.error('Could not connect to MongoDB:', e.message);
    process.exit(1);
  });
