import request from 'supertest';
import { createApp } from '../src/app';
import { NGO } from '../src/models/NGO.model';
import { User } from '../src/models/User.model';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

describe('Phase 3 Dashboards, Donations, Requests, Allocations & Notifications', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('runs complete Admin, Donor, and NGO workflow with real MongoDB dashboard stats and tenant isolation', async () => {
    // 1. Seed Admin
    await User.create({
      name: 'Platform Admin',
      email: 'admin@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin@donatex.org',
      password: 'AdminPassword!123',
    });

    // 2. Register two Donors to verify donor-level data isolation
    const donor1Agent = request.agent(app);
    await donor1Agent.post('/api/auth/register').send({
      name: 'Donor Alpha',
      email: 'donor.alpha@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const donor2Agent = request.agent(app);
    await donor2Agent.post('/api/auth/register').send({
      name: 'Donor Beta',
      email: 'donor.beta@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    // 3. Register NGO (starts as pending)
    const ngoAgent = request.agent(app);
    const ngoReg = await ngoAgent.post('/api/auth/register').send({
      name: 'NGO Lead',
      email: 'ngo.lead@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Community Aid',
        registrationNumber: 'NGO-3001',
        contactEmail: 'aid@community.org',
        contactPhone: '+1 555 0300',
        address: '300 Care St',
      },
    });
    const ngoId = ngoReg.body.ngo._id as string;

    // 4. Donor 1 creates a donation; Donor 2 cannot edit or delete it
    const createDon = await donor1Agent.post('/api/donations').send({
      category: 'Food',
      title: 'Organic Rice Bags',
      description: 'Sealed 10kg rice bags ready for pickup',
      totalQuantity: 20,
      unit: 'bags',
      condition: 'New',
      pickupLocation: '10 Market St, Austin',
    });
    expect(createDon.status).toBe(201);
    expect(createDon.body.donation.status).toBe('Pending');
    const donationId = createDon.body.donation._id as string;

    const donor2Edit = await donor2Agent
      .patch(`/api/donations/${donationId}`)
      .send({ title: 'Hijacked' });
    expect(donor2Edit.status).toBe(403);

    // Donor 2's list only returns Donor 2's donations (0)
    const donor2List = await donor2Agent.get('/api/donations');
    expect(donor2List.status).toBe(200);
    expect(donor2List.body.donations.length).toBe(0);

    // 5. Pending NGO cannot submit request before verification
    const unverifiedNgoReq = await ngoAgent.post('/api/requests').send({
      donationId,
      requestedQuantity: 5,
      purpose: 'Community kitchen support',
    });
    expect(unverifiedNgoReq.status).toBe(403);

    // 6. Admin verifies NGO and approves donation
    const verifyRes = await adminAgent
      .patch(`/api/admin/ngos/${ngoId}/verify`)
      .send({ status: 'verified' });
    expect(verifyRes.status).toBe(200);

    const approveDon = await adminAgent
      .patch(`/api/admin/donations/${donationId}/review`)
      .send({ decision: 'approve', notes: 'Quality verified' });
    expect(approveDon.status).toBe(200);
    expect(approveDon.body.donation.status).toBe('Available');

    // 7. Verified NGO updates NGO profile and submits request for 12 bags
    const ngoProfilePatch = await ngoAgent
      .patch('/api/ngo/profile')
      .send({ mission: 'Zero hunger community pantry' });
    expect(ngoProfilePatch.status).toBe(200);
    expect(ngoProfilePatch.body.ngo.mission).toBe('Zero hunger community pantry');

    const overReq = await ngoAgent.post('/api/requests').send({
      donationId,
      requestedQuantity: 50,
      purpose: 'Exceeds available quantity',
    });
    expect(overReq.status).toBe(400);

    const validReq = await ngoAgent.post('/api/requests').send({
      donationId,
      requestedQuantity: 12,
      purpose: 'Weekly food bank distribution',
    });
    expect(validReq.status).toBe(201);
    const requestId = validReq.body.request._id as string;

    // 8. Admin approves request -> remainingQuantity drops atomically from 20 to 8
    const approveReq = await adminAgent
      .patch(`/api/admin/requests/${requestId}/review`)
      .send({ decision: 'approve' });
    expect(approveReq.status).toBe(200);
    expect(approveReq.body.donation.remainingQuantity).toBe(8);
    expect(approveReq.body.distribution.status).toBe('Allocated');
    const distributionId = approveReq.body.distribution._id as string;

    // 9. NGO marks distribution Ready -> Collected -> Distributed
    const readyRes = await ngoAgent
      .patch(`/api/distributions/${distributionId}/status`)
      .send({ status: 'Ready for Collection' });
    expect(readyRes.status).toBe(200);

    const distRes = await ngoAgent
      .patch(`/api/distributions/${distributionId}/status`)
      .send({ status: 'Distributed', beneficiarySummary: 'Served 48 households' });
    expect(distRes.status).toBe(200);
    expect(distRes.body.distribution.status).toBe('Distributed');

    // 10. Verify role-specific dashboards calculate real MongoDB counts
    const adminDash = await adminAgent.get('/api/dashboard/admin');
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.stats.totalDonations).toBe(1);
    expect(adminDash.body.stats.totalDonors).toBe(2);
    expect(adminDash.body.stats.verifiedNgos).toBe(1);
    expect(adminDash.body.stats.completedDistributions).toBe(1);

    const donorDash = await donor1Agent.get('/api/dashboard/donor');
    expect(donorDash.status).toBe(200);
    expect(donorDash.body.stats.totalDonations).toBe(1);
    expect(donorDash.body.stats.totalUnitsDonated).toBe(20);
    expect(donorDash.body.stats.remainingUnits).toBe(8);

    const ngoDash = await ngoAgent.get('/api/dashboard/ngo');
    expect(ngoDash.status).toBe(200);
    expect(ngoDash.body.stats.submittedRequests).toBe(1);
    expect(ngoDash.body.stats.approvedRequests).toBe(1);
    expect(ngoDash.body.stats.distributedCount).toBe(1);

    // 11. Role dashboard cross-access blocked
    const donorBlockedAdmin = await donor1Agent.get('/api/dashboard/admin');
    expect(donorBlockedAdmin.status).toBe(403);

    const ngoBlockedDonor = await ngoAgent.get('/api/dashboard/donor');
    expect(ngoBlockedDonor.status).toBe(403);

    // 12. Notifications persisted and scoped to recipient
    const donorNotifs = await donor1Agent.get('/api/notifications');
    expect(donorNotifs.status).toBe(200);
    expect(donorNotifs.body.notifications.length).toBeGreaterThan(0);

    const markAll = await donor1Agent.patch('/api/notifications/read-all');
    expect(markAll.status).toBe(200);

    const donorNotifsAfter = await donor1Agent.get('/api/notifications');
    expect(donorNotifsAfter.body.unreadCount).toBe(0);

    // Ensure NGO profile exists cleanly
    const storedNgo = await NGO.findById(ngoId);
    expect(storedNgo?.verificationStatus).toBe('verified');
  });
});
