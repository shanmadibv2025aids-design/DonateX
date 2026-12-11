import http from 'http';
import request from 'supertest';
import { io as createClientSocket, type Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../src/app';
import { User } from '../src/models/User.model';
import { closeSocketServer, initSocketServer } from '../src/sockets/socketServer';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

function extractCookieHeader(setCookie?: string[] | string): string {
  if (!setCookie) return '';
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return raw.split(';')[0] ?? '';
}

function connectSocket(port: number, cookieHeader?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = createClientSocket(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: cookieHeader ? { Cookie: cookieHeader } : undefined,
    });

    const timeout = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 5000);

    client.once('connect', () => {
      clearTimeout(timeout);
      resolve(client);
    });

    client.once('connect_error', (err) => {
      clearTimeout(timeout);
      client.disconnect();
      reject(err);
    });
  });
}

function waitForEvent<T = unknown>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 3000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('Phase 7 Socket.io Authentication, Room Isolation & Real-Time Events', () => {
  const app = createApp();
  let httpServer: http.Server;
  let port: number;
  const openSockets: ClientSocket[] = [];

  beforeAll(async () => {
    await connectTestDb();
    httpServer = http.createServer(app);
    initSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterEach(() => {
    while (openSockets.length > 0) {
      const sock = openSockets.pop();
      sock?.disconnect();
    }
  });

  afterAll(async () => {
    closeSocketServer();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await disconnectTestDb();
  });

  it('rejects unauthenticated, invalid-JWT, and deactivated user socket connections', async () => {
    await expect(connectSocket(port)).rejects.toThrow('Authentication required');
    await expect(connectSocket(port, 'donatex_token=invalid.jwt.token')).rejects.toThrow(
      'Invalid or expired session'
    );

    const donorReg = await request(app).post('/api/auth/register').send({
      name: 'Inactive Donor',
      email: 'inactive.p7@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });
    const cookie = extractCookieHeader(donorReg.headers['set-cookie']);

    await User.findByIdAndUpdate(donorReg.body.user._id, { $set: { isActive: false } });
    await expect(connectSocket(port, cookie)).rejects.toThrow('Account inactive or unavailable');
  });

  it('enforces room authorization and broadcasts real-time notifications, donation, request, and distribution events', async () => {
    // Seed admin
    await User.create({
      name: 'Admin P7',
      email: 'admin.p7@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    const adminLogin = await adminAgent.post('/api/auth/login').send({
      email: 'admin.p7@donatex.org',
      password: 'AdminPassword!123',
    });
    const adminCookie = extractCookieHeader(adminLogin.headers['set-cookie']);

    // Register Donor
    const donorAgent = request.agent(app);
    const donorReg = await donorAgent.post('/api/auth/register').send({
      name: 'Donor P7',
      email: 'donor.p7@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });
    const donorCookie = extractCookieHeader(donorReg.headers['set-cookie']);

    // Register NGO1 (verified) and NGO2 (verified) + NGO3 (pending)
    const ngo1Agent = request.agent(app);
    const ngo1Reg = await ngo1Agent.post('/api/auth/register').send({
      name: 'NGO1 P7',
      email: 'ngo1.p7@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Verified Relief One',
        registrationNumber: 'NGO-7001',
        contactEmail: 'ngo1@relief.org',
        contactPhone: '+1 555 0701',
        address: '100 First St',
      },
    });
    const ngo1Cookie = extractCookieHeader(ngo1Reg.headers['set-cookie']);
    await adminAgent
      .patch(`/api/admin/ngos/${ngo1Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    const ngo2Agent = request.agent(app);
    const ngo2Reg = await ngo2Agent.post('/api/auth/register').send({
      name: 'NGO2 P7',
      email: 'ngo2.p7@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Verified Relief Two',
        registrationNumber: 'NGO-7002',
        contactEmail: 'ngo2@relief.org',
        contactPhone: '+1 555 0702',
        address: '200 Second St',
      },
    });
    const ngo2Cookie = extractCookieHeader(ngo2Reg.headers['set-cookie']);
    await adminAgent
      .patch(`/api/admin/ngos/${ngo2Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    const pendingNgoReg = await request(app).post('/api/auth/register').send({
      name: 'Pending NGO P7',
      email: 'pending.p7@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Pending Relief',
        registrationNumber: 'NGO-7003',
        contactEmail: 'pending@relief.org',
        contactPhone: '+1 555 0703',
        address: '300 Third St',
      },
    });
    const pendingNgoCookie = extractCookieHeader(pendingNgoReg.headers['set-cookie']);

    // Connect authenticated sockets
    const adminSocket = await connectSocket(port, adminCookie);
    const donorSocket = await connectSocket(port, donorCookie);
    const ngo1Socket = await connectSocket(port, ngo1Cookie);
    const ngo2Socket = await connectSocket(port, ngo2Cookie);
    const pendingNgoSocket = await connectSocket(port, pendingNgoCookie);
    openSockets.push(adminSocket, donorSocket, ngo1Socket, ngo2Socket, pendingNgoSocket);

    // Reject client-initiated manual room join
    const errorPromise = waitForEvent<{ message: string }>(donorSocket, 'socket:error');
    donorSocket.emit('join:room', 'role:admin');
    const joinErr = await errorPromise;
    expect(joinErr.message).toContain('not permitted');

    // Track unauthorized leaks
    let ngo1GotPendingDonation = false;
    let pendingNgoGotAvailableDonation = false;
    let ngo2GotNgo1Request = false;
    let ngo2GotNgo1Distribution = false;

    ngo1Socket.once('donation:updated', (p: { status: string }) => {
      if (p.status === 'Pending') ngo1GotPendingDonation = true;
    });
    pendingNgoSocket.on('donation:updated', () => {
      pendingNgoGotAvailableDonation = true;
    });
    ngo2Socket.on('request:updated', () => {
      ngo2GotNgo1Request = true;
    });
    ngo2Socket.on('distribution:updated', () => {
      ngo2GotNgo1Distribution = true;
    });

    // 1. Donor creates donation -> Admin gets notification:new + donation:updated + activity:new
    const adminNotifPromise = waitForEvent<{ title: string }>(adminSocket, 'notification:new');
    const adminDonPromise = waitForEvent<{ status: string }>(adminSocket, 'donation:updated');
    const adminActPromise = waitForEvent<{ action: string }>(adminSocket, 'activity:new');

    const createDon = await donorAgent.post('/api/donations').send({
      category: 'Medical Supplies',
      title: 'Emergency First Aid Boxes',
      description: '10 complete first aid kits for field clinics',
      totalQuantity: 10,
      unit: 'boxes',
      condition: 'New',
      pickupLocation: '10 Clinic Rd',
    });
    expect(createDon.status).toBe(201);
    const donationId = createDon.body.donation._id as string;

    const [adminNotif, adminDon, adminAct] = await Promise.all([
      adminNotifPromise,
      adminDonPromise,
      adminActPromise,
    ]);
    expect(adminNotif.title).toBe('New Donation Submitted');
    expect(adminDon.status).toBe('Pending');
    expect(adminAct.action).toBe('DONATION_CREATED');
    expect(ngo1GotPendingDonation).toBe(false);

    // 2. Admin approves donation -> Donor gets notification:new + donation:updated; Verified NGO1 gets Available
    const donorApproveNotif = waitForEvent<{ title: string }>(donorSocket, 'notification:new');
    const ngo1AvailableEvt = waitForEvent<{ status: string }>(ngo1Socket, 'donation:updated');

    await adminAgent
      .patch(`/api/admin/donations/${donationId}/review`)
      .send({ decision: 'approve' });

    const [dNotif, n1Avail] = await Promise.all([donorApproveNotif, ngo1AvailableEvt]);
    expect(dNotif.title).toBe('Donation Approved');
    expect(n1Avail.status).toBe('Available');
    expect(pendingNgoGotAvailableDonation).toBe(false);

    // 3. Verified NGO1 requests stock -> Admin & Donor receive request:updated
    const adminReqEvt = waitForEvent<{ action: string }>(adminSocket, 'request:updated');
    const donorReqEvt = waitForEvent<{ action: string }>(donorSocket, 'request:updated');

    const reqRes = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 10,
      purpose: 'Flood clinic first aid response',
    });
    expect(reqRes.status).toBe(201);
    const requestId = reqRes.body.request._id as string;

    await Promise.all([adminReqEvt, donorReqEvt]);
    expect(ngo2GotNgo1Request).toBe(false);

    // 4. Admin approves request -> NGO1 gets notification:new + distribution:updated
    const ngo1NotifEvt = waitForEvent<{ title: string }>(ngo1Socket, 'notification:new');
    const ngo1DistEvt = waitForEvent<{ status: string }>(ngo1Socket, 'distribution:updated');

    const approveReq = await adminAgent
      .patch(`/api/admin/requests/${requestId}/review`)
      .send({ decision: 'approve' });
    expect(approveReq.status).toBe(200);
    const distId = approveReq.body.distribution._id as string;

    const [n1Notif, n1Dist] = await Promise.all([ngo1NotifEvt, ngo1DistEvt]);
    expect(n1Notif.title).toBe('Resource Request Approved');
    expect(n1Dist.status).toBe('Allocated');
    expect(ngo2GotNgo1Distribution).toBe(false);

    // 5. NGO1 updates milestone to Distributed -> Donor gets distribution:updated + notification:new
    const donorDistEvt = waitForEvent<{ status: string }>(donorSocket, 'distribution:updated');
    const donorDistNotif = waitForEvent<{ title: string }>(donorSocket, 'notification:new');

    await ngo1Agent
      .patch(`/api/distributions/${distId}/status`)
      .send({ status: 'Distributed', beneficiarySummary: 'Supplied 2 clinics' });

    const [dDist, dDistNotif] = await Promise.all([donorDistEvt, donorDistNotif]);
    expect(dDist.status).toBe('Distributed');
    expect(dDistNotif.title).toBe('Distribution Update: Distributed');
    expect(ngo2GotNgo1Distribution).toBe(false);
  });
});
