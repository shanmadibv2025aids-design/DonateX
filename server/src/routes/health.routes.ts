import { Router } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';

const router = Router();

router.get('/', (_req, res) => {
  const readyStateMap: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const dbStatus = env.MONGODB_URI
    ? readyStateMap[mongoose.connection.readyState] ?? 'unknown'
    : 'not_configured';

  res.status(200).json({
    success: true,
    service: 'DonateX API',
    status: 'healthy',
    environment: env.NODE_ENV,
    database: dbStatus,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

export default router;
