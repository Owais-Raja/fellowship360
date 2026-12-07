import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env as defaultEnv } from './config/env.js';
import { isPlaceholderUri } from './db/connect.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';

export function createApp({ env = defaultEnv, getDbStatus, ...deps } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true
    })
  );
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));

  const defaultDbStatus = () => ({
    configured: !isPlaceholderUri(env.mongodbUri),
    connected: mongoose.connection.readyState === 1
  });

  const apiRouter = createApiRouter({ env, getDbStatus: getDbStatus || defaultDbStatus, ...deps });
  app.locals.modules = apiRouter.modules;
  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
