import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase, isPlaceholderUri } from './db/connect.js';
import { createApp } from './app.js';
import { User } from './modules/auth/User.js';
import { initializeAudit } from './modules/audit/audit.js';
import { defineSchemeModels } from './modules/schemes/index.js';
import { defineOcrModels } from './modules/ocr/index.js';
import { defineAnalysisModels } from './modules/ai/index.js';

async function startServer() {
  const dbConfigured = !isPlaceholderUri(env.mongodbUri);
  if (!dbConfigured) {
    console.warn('[server] MONGODB_URI is not configured yet; starting API in fixture/health mode without DB connection.');
  } else {
    try {
      await connectDatabase(env.mongodbUri);
      await User.init();
      await initializeAudit();
      await Promise.all([
        ...Object.values(defineSchemeModels(mongoose)).map((model) => model.init()),
        defineOcrModels(mongoose).OcrExtraction.init(),
        defineAnalysisModels(mongoose).AiAnalysis.init()
      ]);
      console.log('[server] Connected to MongoDB.');
    } catch (error) {
      console.error(`[server] Database initialization failed (${error.name}). Check database configuration and connectivity.`);
      process.exitCode = 1;
      return;
    }
  }

  const app = createApp({ env });
  if (dbConfigured) {
    try {
      await app.locals.modules.applications.initialize();
      await app.locals.modules.review.initialize();
      await app.locals.modules.ocr.service.recoverInterrupted();
    } catch (error) {
      console.error(`[server] Module initialization failed (${error.name}).`);
      process.exitCode = 1;
      return;
    }
  }

  const server = app.listen(env.port, () => {
    console.log(`[server] TribalScholar API listening on http://localhost:${env.port}/api/v1/health`);
  });

  const shutdown = async () => {
    await app.locals.modules?.ocr?.shutdown().catch(() => {});
    server.close();
    await disconnectDatabase().catch(() => {});
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer();
