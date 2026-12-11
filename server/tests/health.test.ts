import request from 'supertest';
import { createApp } from '../src/app';

describe('GET /api/health', () => {
  it('returns healthy status and service metadata', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.service).toBe('DonateX API');
    expect(res.body.status).toBe('healthy');
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('returns 404 for unknown routes', async () => {
    const app = createApp();
    const res = await request(app).get('/api/unknown-endpoint');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
