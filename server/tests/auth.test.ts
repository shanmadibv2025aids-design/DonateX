import request from 'supertest';
import { createApp } from '../src/app';
import { ActivityLog } from '../src/models/ActivityLog.model';
import { NGO } from '../src/models/NGO.model';
import { User } from '../src/models/User.model';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

describe('Authentication, Registration & RBAC API', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('registers a donor, hashes password, sets HttpOnly cookie, and hides password field', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Donor One',
      email: 'donor1@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
      phone: '+1 555 0100',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.user.email).toBe('donor1@example.org');
    expect(res.body.user.role).toBe('donor');
    expect(res.body.user.password).toBeUndefined();

    const setCookieHeader = res.headers['set-cookie'];
    expect(Array.isArray(setCookieHeader)).toBe(true);
    expect(setCookieHeader[0]).toContain('donatex_token=');
    expect(setCookieHeader[0]).toContain('HttpOnly');

    const storedUser = await User.findOne({ email: 'donor1@example.org' }).select('+password');
    expect(storedUser).not.toBeNull();
    expect(storedUser!.password).not.toBe('StrongPassword!123');
    expect(storedUser!.password.startsWith('$2')).toBe(true);

    const log = await ActivityLog.findOne({ action: 'AUTH_REGISTER' });
    expect(log).not.toBeNull();
  });

  it('rejects self-registration with admin role (privilege escalation protection)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Fake Admin',
      email: 'fakeadmin@example.org',
      password: 'StrongPassword!123',
      role: 'admin',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    const created = await User.findOne({ email: 'fakeadmin@example.org' });
    expect(created).toBeNull();
  });

  it('registers an NGO with pending status and rejects SSRF localhost website URLs', async () => {
    const badUrlRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'NGO Coordinator',
        email: 'ngo1@example.org',
        password: 'StrongPassword!123',
        role: 'ngo',
        ngoDetails: {
          organizationName: 'Care Network',
          registrationNumber: 'NGO-1001',
          contactEmail: 'contact@carenetwork.org',
          contactPhone: '+1 555 0200',
          address: '100 Relief Way',
          website: 'http://127.0.0.1:8080/internal',
        },
      });

    expect(badUrlRes.status).toBe(400);

    const validRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'NGO Coordinator',
        email: 'ngo1@example.org',
        password: 'StrongPassword!123',
        role: 'ngo',
        ngoDetails: {
          organizationName: 'Care Network',
          registrationNumber: 'NGO-1001',
          contactEmail: 'contact@carenetwork.org',
          contactPhone: '+1 555 0200',
          address: '100 Relief Way',
          website: 'https://carenetwork.org',
        },
      });

    expect(validRes.status).toBe(201);
    expect(validRes.body.ngo.verificationStatus).toBe('pending');
    expect(validRes.body.ngo.registrationNumber).toBe('NGO-1001');
  });

  it('logs in with valid credentials, rejects bad passwords, and supports /me and /logout', async () => {
    await User.create({
      name: 'Test Donor',
      email: 'testdonor@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'testdonor@example.org',
      password: 'WrongPassword!1',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.message).toBe('Invalid email or password');

    const agent = request.agent(app);
    const goodLogin = await agent.post('/api/auth/login').send({
      email: 'testdonor@example.org',
      password: 'StrongPassword!123',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.user.email).toBe('testdonor@example.org');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('testdonor@example.org');

    // Attempt mass-assignment of role via profile update
    const patchRes = await agent.patch('/api/auth/profile').send({
      name: 'Updated Donor',
      role: 'admin',
      isActive: false,
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.name).toBe('Updated Donor');
    expect(patchRes.body.user.role).toBe('donor');

    await agent.post('/api/auth/logout');
    const afterLogoutMe = await agent.get('/api/auth/me');
    expect(afterLogoutMe.status).toBe(401);
  });

  it('strips NoSQL injection operators from login payload', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: { $ne: '' },
        password: 'anything',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('enforces RBAC on admin routes and allows admin to verify an NGO', async () => {
    const adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });
    expect(adminUser.role).toBe('admin');

    const donorAgent = request.agent(app);
    await donorAgent.post('/api/auth/register').send({
      name: 'Donor RBAC',
      email: 'donor.rbac@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const ngoAgent = request.agent(app);
    const ngoReg = await ngoAgent.post('/api/auth/register').send({
      name: 'NGO RBAC',
      email: 'ngo.rbac@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Relief Partners',
        registrationNumber: 'NGO-9001',
        contactEmail: 'team@reliefpartners.org',
        contactPhone: '+1 555 0900',
        address: '500 Aid Avenue',
      },
    });
    const ngoId = ngoReg.body.ngo._id as string;

    // Unauthenticated blocked
    const unauthRes = await request(app).get('/api/admin/ngos');
    expect(unauthRes.status).toBe(401);

    // Donor blocked
    const donorBlocked = await donorAgent.get('/api/admin/ngos');
    expect(donorBlocked.status).toBe(403);

    // NGO blocked
    const ngoBlocked = await ngoAgent.patch(`/api/admin/ngos/${ngoId}/verify`).send({
      status: 'verified',
    });
    expect(ngoBlocked.status).toBe(403);

    // Admin allowed
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin@donatex.org',
      password: 'AdminPassword!123',
    });

    const listRes = await adminAgent.get('/api/admin/ngos?status=pending');
    expect(listRes.status).toBe(200);
    expect(listRes.body.ngos.length).toBe(1);

    const verifyRes = await adminAgent.patch(`/api/admin/ngos/${ngoId}/verify`).send({
      status: 'verified',
      notes: 'Registration certificate confirmed',
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.ngo.verificationStatus).toBe('verified');

    const updatedNgo = await NGO.findById(ngoId);
    expect(updatedNgo?.verificationStatus).toBe('verified');
  });
});
