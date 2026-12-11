import http from 'http';
import mongoose from 'mongoose';
import { createApp } from './app';
import { env } from './config/env';
import { closeSocketServer, initSocketServer } from './sockets/socketServer';
import { logger } from './utils/logger';

async function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI) {
    logger.warn('MONGODB_URI is not configured. Running without active MongoDB connection.');
    return;
  }

  await mongoose.connect(env.MONGODB_URI);
  logger.info('Connected to MongoDB');
}

async function startServer(): Promise<void> {
  try {
    await connectDatabase();

    const app = createApp();
    const server = http.createServer(app);
    initSocketServer(server);

    server.listen(env.PORT, () => {
      logger.info(`DonateX server listening on port ${env.PORT} (${env.NODE_ENV})`);
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      closeSocketServer();
      server.close(async () => {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.disconnect();
        }
        logger.info('Shutdown complete');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (error) {
    logger.error('Failed to start server', { error });
    process.exit(1);
  }
}

void startServer();
