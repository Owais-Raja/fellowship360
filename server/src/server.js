import { env } from './config/env.js';
import { connectDatabase, isPlaceholderUri } from './db/connect.js';
import { createApp } from './app.js';
import { User } from './modules/auth/User.js';
import { initializeAudit } from './modules/audit/audit.js';
import mongoose from 'mongoose';
import { defineSchemeModels } from './modules/schemes/index.js';

async function startServer() {
  if (isPlaceholderUri(env.mongodbUri)) {
    console.warn('[server] MONGODB_URI is not configured yet; starting API in fixture/health mode without DB connection.');
  } else {
    try {
      await connectDatabase(env.mongodbUri);
      await User.init();
      await initializeAudit();
      await Promise.all(Object.values(defineSchemeModels(mongoose)).map((model) => model.init()));
      console.log('[server] Connected to MongoDB.');
    } catch (error) {
      console.error(`[server] Database initialization failed (${error.name}). Check database configuration and connectivity.`);
      process.exitCode = 1;
      return;
    }
  }

  const app = createApp({ env });
  app.listen(env.port, () => {
    console.log(`[server] TribalScholar API listening on http://localhost:${env.port}/api/v1/health`);
  });
}

startServer();
