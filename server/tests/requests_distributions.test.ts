import request from 'supertest';
import { createApp } from '../src/app';
import { Distribution } from '../src/models/Distribution.model';
import { Donation } from '../src/models/Donation.model';
import { Notification } from '../src/models/Notification.model';
import { User } from '../src/models/User.model';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

describe('Phase 5 NGO Requests, Admin Approvals, Atomic Allocation & Distribution Milestones', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  async function setupScenario() {
    await User.create({
      name: 'Admin P5',
      email: 'admin.p5@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin.p5@donatex.org',
      password: 'AdminPassword!123',
    });

    const donorAgent = request.agent(app);
    await donorAgent.post('/api/auth/register').send({
      name: 'Donor P5',
      email: 'donor.p5@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const ngo1Agent = request.agent(app);
    const ngo1Reg = await ngo1Agent.post('/api/auth/register').send({
      name: 'NGO One Lead',
      email: 'ngo1.p5@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'North Shelter Network',
        registrationNumber: 'NGO-5001',
        contactEmail: 'ops@northshelter.org',
        contactPhone: '+1 555 0501',
        address: '101 Shelter Ln',
      },
    });
    await adminAgent
      .patch(`/api/admin/ngos/${ngo1Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    const ngo2Agent = request.agent(app);
    const ngo2Reg = await ngo2Agent.post('/api/auth/register').send({
      name: 'NGO Two Lead',
      email: 'ngo2.p5@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'South Outreach Hub',
        registrationNumber: 'NGO-5002',
        contactEmail: 'ops@southoutreach.org',
        contactPhone: '+1 555 0502',
        address: '202 Outreach Rd',
      },
    });
    await adminAgent
      .patch(`/api/admin/ngos/${ngo2Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    const donRes = await donorAgent.post('/api/donations').send({
      category: 'Food',
      title: 'Emergency Ration Boxes',
      description: '15 sealed boxes of dry grains, oil, and lentils',
      totalQuantity: 15,
      unit: 'boxes',
      condition: 'New',
      pickupLocation: '50 Warehouse Rd, Austin',
    });
    const donationId = donRes.body.donation._id as string;

    await adminAgent
      .patch(`/api/admin/donations/${donationId}/review`)
      .send({ decision: 'approve' });

    return { adminAgent, donorAgent, ngo1Agent, ngo2Agent, donationId };
  }

  it('allows NGO to cancel own pending request, blocks other NGOs, and restores Available status', async () => {
    const { ngo1Agent, ngo2Agent, donationId } = await setupScenario();

    const createReq = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 6,
      purpose: 'Weekend community pantry distribution',
    });
    expect(createReq.status).toBe(201);
    const reqId = createReq.body.request._id as string;

    // Duplicate pending request by same NGO blocked
    const dupReq = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 4,
      purpose: 'Duplicate attempt',
    });
    expect(dupReq.status).toBe(409);

    // Other NGO cannot cancel NGO1's request
    const crossCancel = await ngo2Agent.patch(`/api/requests/${reqId}/cancel`);
    expect(crossCancel.status).toBe(403);

    // Owning NGO cancels pending request -> parent donation reverts to Available
    const cancelRes = await ngo1Agent.patch(`/api/requests/${reqId}/cancel`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.request.status).toBe('cancelled');

    const donation = await Donation.findById(donationId);
    expect(donation?.status).toBe('Available');
    expect(donation?.remainingQuantity).toBe(15);
  });

  it('requires rejection reason, prevents over-allocation, and prevents concurrent double-approval', async () => {
    const { adminAgent, ngo1Agent, ngo2Agent, donationId } = await setupScenario();

    const r1 = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 10,
      purpose: 'Primary family shelter rations',
    });
    const r2 = await ngo2Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 8,
      purpose: 'Secondary relief camp supply',
    });
    const r1Id = r1.body.request._id as string;
    const r2Id = r2.body.request._id as string;

    // Reject without reason fails Zod validation (400)
    const badReject = await adminAgent
      .patch(`/api/admin/requests/${r2Id}/review`)
      .send({ decision: 'reject', notes: 'no' });
    expect(badReject.status).toBe(400);

    // Concurrent double-approval on r1 must allocate once and reject second attempt
    const [resA, resB] = await Promise.all([
      adminAgent.patch(`/api/admin/requests/${r1Id}/review`).send({ decision: 'approve' }),
      adminAgent.patch(`/api/admin/requests/${r1Id}/review`).send({ decision: 'approve' }),
    ]);
    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const distCount = await Distribution.countDocuments({ request: r1Id });
    expect(distCount).toBe(1);

    const afterR1 = await Donation.findById(donationId);
    expect(afterR1?.remainingQuantity).toBe(5);

    // Approving r2 (8 boxes) when only 5 remain fails with 409 and keeps r2 pending
    const overAllocate = await adminAgent
      .patch(`/api/admin/requests/${r2Id}/review`)
      .send({ decision: 'approve' });
    expect(overAllocate.status).toBe(409);

    const afterOver = await Donation.findById(donationId);
    expect(afterOver?.remainingQuantity).toBe(5);

    // Valid rejection with reason succeeds and notifies NGO2
    const rejectR2 = await adminAgent.patch(`/api/admin/requests/${r2Id}/review`).send({
      decision: 'reject',
      notes: 'Remaining stock is insufficient for requested quantity',
    });
    expect(rejectR2.status).toBe(200);
    expect(rejectR2.body.request.status).toBe('rejected');

    // Approved request cannot be cancelled by NGO1
    const cancelApproved = await ngo1Agent.patch(`/api/requests/${r1Id}/cancel`);
    expect(cancelApproved.status).toBe(400);
  });

  it('tracks collection scheduling, milestone history, evidence validation, and completed request filters', async () => {
    const { adminAgent, donorAgent, ngo1Agent, ngo2Agent, donationId } = await setupScenario();

    const r1 = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 15,
      purpose: 'Full batch distribution for flood relief',
    });
    const r1Id = r1.body.request._id as string;

    const approveRes = await adminAgent
      .patch(`/api/admin/requests/${r1Id}/review`)
      .send({ decision: 'approve', notes: 'Full allocation approved' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.donation.remainingQuantity).toBe(0);
    expect(approveRes.body.donation.status).toBe('Allocated');
    const distId = approveRes.body.distribution._id as string;

    // Donor and unrelated NGO cannot update distribution milestones
    const donorBlocked = await donorAgent
      .patch(`/api/distributions/${distId}/status`)
      .send({ status: 'Collected' });
    expect(donorBlocked.status).toBe(403);

    const ngo2Blocked = await ngo2Agent
      .patch(`/api/distributions/${distId}/status`)
      .send({ status: 'Collected' });
    expect(ngo2Blocked.status).toBe(403);

    // SSRF localhost evidence URL rejected
    const badEvidence = await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Ready for Collection',
      evidenceUrl: 'http://localhost:9000/secret',
    });
    expect(badEvidence.status).toBe(400);

    // Milestone 1: Ready for Collection with schedule
    const scheduleTime = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const m1 = await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Ready for Collection',
      scheduledCollectionAt: scheduleTime,
      collectedByName: 'Sam Rivera',
    });
    expect(m1.status).toBe(200);
    expect(m1.body.distribution.status).toBe('Ready for Collection');

    // Milestone 2: Collected
    const m2 = await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Collected',
      collectedByName: 'Sam Rivera',
      evidenceNote: 'Signed warehouse receipt #WR-882',
    });
    expect(m2.status).toBe(200);
    expect(m2.body.distribution.collectionDate).toBeDefined();

    // Milestone 3: Distributed
    const m3 = await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Distributed',
      beneficiarySummary: 'Delivered to 30 households in East District',
      evidenceUrl: 'https://example.org/reports/relief-882.pdf',
    });
    expect(m3.status).toBe(200);
    expect(m3.body.distribution.status).toBe('Distributed');
    expect(m3.body.distribution.milestoneHistory.length).toBe(4);

    // Backward transition from Distributed fails
    const backward = await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Collected',
    });
    expect(backward.status).toBe(400);

    // Parent donation synced to Distributed
    const finalDonation = await Donation.findById(donationId);
    expect(finalDonation?.status).toBe('Distributed');

    // Completed request filter returns r1
    const completedReqs = await adminAgent.get('/api/requests?status=completed');
    expect(completedReqs.status).toBe(200);
    expect(completedReqs.body.requests.length).toBe(1);
    expect(completedReqs.body.requests[0].distributionStatus).toBe('Distributed');

    // Notifications persisted for donor & admin
    const notifCount = await Notification.countDocuments();
    expect(notifCount).toBeGreaterThanOrEqual(4);
  });
});
