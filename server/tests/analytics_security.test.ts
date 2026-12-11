import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { Donation } from '../src/models/Donation.model';
import { User } from '../src/models/User.model';
import { sanitizeCsvCell } from '../src/services/analytics.service';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

describe('Phase 9 Analytics, Reporting & Security Hardening API', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  async function seedWorkflowData() {
    await User.create({
      name: 'Admin User',
      email: 'admin.p9@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin.p9@donatex.org',
      password: 'AdminPassword!123',
    });

    const donor1Agent = request.agent(app);
    await donor1Agent.post('/api/auth/register').send({
      name: 'Donor One',
      email: 'donor1.p9@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const donor2Agent = request.agent(app);
    await donor2Agent.post('/api/auth/register').send({
      name: 'Donor Two',
      email: 'donor2.p9@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const ngo1Agent = request.agent(app);
    const ngo1Reg = await ngo1Agent.post('/api/auth/register').send({
      name: 'NGO One',
      email: 'ngo1.p9@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Harvest Aid',
        registrationNumber: 'NGO-9001',
        contactEmail: 'ops@harvestaid.org',
        contactPhone: '+1 555 0901',
        address: '901 Harvest St',
      },
    });
    await adminAgent
      .patch(`/api/admin/ngos/${ngo1Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    const ngo2Agent = request.agent(app);
    await ngo2Agent.post('/api/auth/register').send({
      name: 'NGO Two Pending',
      email: 'ngo2.p9@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Pending Relief',
        registrationNumber: 'NGO-9002',
        contactEmail: 'ops@pendingrelief.org',
        contactPhone: '+1 555 0902',
        address: '902 Wait Ave',
      },
    });

    // Donor 1 creates 2 donations: one gets Distributed, one stays Pending
    const don1Create = await donor1Agent.post('/api/donations').send({
      title: 'Organic Rice Packs',
      description: 'Sealed rice sacks ready for community kitchens',
      category: 'Food',
      totalQuantity: 100,
      unit: 'kg',
      pickupLocation: 'Depot 1',
      expiryDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const don1Id = don1Create.body.donation._id as string;

    await adminAgent.patch(`/api/donations/${don1Id}/status`).send({ status: 'Approved' });
    await adminAgent.patch(`/api/donations/${don1Id}/status`).send({ status: 'Available' });

    // Donor 1 creates a formula-injection payload title to test CSV sanitization
    const donFormulaCreate = await donor1Agent.post('/api/donations').send({
      title: '=SUM(A1:A2) Medical Masks',
      description: 'Boxed surgical masks with benign edge title test',
      category: 'Medical Supplies',
      totalQuantity: 50,
      unit: 'boxes',
      pickupLocation: 'Depot 2',
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
    expect(donFormulaCreate.status).toBe(201);

    // Donor 2 creates 1 donation
    await donor2Agent.post('/api/donations').send({
      title: 'Winter Blankets',
      description: 'Clean insulated blankets for winter shelters',
      category: 'Clothes',
      totalQuantity: 30,
      unit: 'pieces',
      pickupLocation: 'Depot 3',
    });

    // NGO 1 requests 60 kg from Donor 1's Food donation -> approved -> Ready -> Collected -> Distributed
    const reqRes = await ngo1Agent.post('/api/requests').send({
      donationId: don1Id,
      requestedQuantity: 60,
      purpose: 'Weekly food distribution drive for flood-affected households',
    });
    expect(reqRes.status).toBe(201);
    const reqId = reqRes.body.request._id as string;

    const approveReq = await adminAgent.patch(`/api/admin/requests/${reqId}/review`).send({
      decision: 'approve',
      notes: 'Verified pantry storage',
    });
    expect(approveReq.status).toBe(200);
    const distId = approveReq.body.distribution._id as string;

    await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Ready for Collection',
      scheduledCollectionAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    });
    await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Collected',
      collectedByName: 'Volunteer A',
    });
    await ngo1Agent.patch(`/api/distributions/${distId}/status`).send({
      status: 'Distributed',
      beneficiarySummary: 'Served 60 families across Ward 4',
    });

    // Backdate one older donation to verify date-range filtering isolates windows cleanly
    await Donation.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(donFormulaCreate.body.donation._id as string) },
      { $set: { createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) } }
    );

    return { adminAgent, donor1Agent, donor2Agent, ngo1Agent, ngo2Agent, don1Id };
  }

  it('provides accurate Admin analytics with RBAC enforcement and date/category filtering', async () => {
    const { adminAgent, donor1Agent, ngo1Agent } = await seedWorkflowData();

    const unauth = await request(app).get('/api/analytics/admin');
    expect(unauth.status).toBe(401);

    const donorForbidden = await donor1Agent.get('/api/analytics/admin');
    expect(donorForbidden.status).toBe(403);

    const ngoForbidden = await ngo1Agent.get('/api/analytics/admin');
    expect(ngoForbidden.status).toBe(403);

    // Invalid date range returns 400
    const badRange = await adminAgent.get('/api/analytics/admin').query({
      startDate: '2026-12-10',
      endDate: '2026-12-01',
    });
    expect(badRange.status).toBe(400);

    // Full window (6m) sees all 3 donations, 2 NGOs (1 verified), 2 active donors, 1 distributed
    const fullRes = await adminAgent.get('/api/analytics/admin').query({ range: '6m' });
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.summary.totalDonations).toBe(3);
    expect(fullRes.body.summary.pendingDonations).toBe(2);
    expect(fullRes.body.summary.approvedDonations).toBe(1);
    expect(fullRes.body.summary.totalNgos).toBe(2);
    expect(fullRes.body.summary.verifiedNgos).toBe(1);
    expect(fullRes.body.summary.activeDonors).toBe(2);
    expect(fullRes.body.summary.completedDistributions).toBe(1);
    expect(fullRes.body.summary.allocatedUnits).toBe(60);
    expect(fullRes.body.categoryBreakdown.length).toBeGreaterThanOrEqual(6);
    expect(fullRes.body.trends.length).toBeGreaterThan(0);

    // 7d window excludes the 40-day-old Medical Supplies donation
    const recentRes = await adminAgent.get('/api/analytics/admin').query({ range: '7d' });
    expect(recentRes.status).toBe(200);
    expect(recentRes.body.summary.totalDonations).toBe(2);

    // Category filter returns only Food donation
    const foodRes = await adminAgent
      .get('/api/analytics/admin')
      .query({ range: '6m', category: 'Food' });
    expect(foodRes.status).toBe(200);
    expect(foodRes.body.summary.totalDonations).toBe(1);
    expect(foodRes.body.summary.pledgedUnits).toBe(100);
  });

  it('provides role-isolated Donor and NGO analytics metrics', async () => {
    const { donor1Agent, donor2Agent, ngo1Agent } = await seedWorkflowData();

    // Donor 1 sees 2 donations, 150 pledged units, 60 allocated, 1 NGO supported
    const d1Res = await donor1Agent.get('/api/analytics/donor').query({ range: '6m' });
    expect(d1Res.status).toBe(200);
    expect(d1Res.body.summary.totalDonations).toBe(2);
    expect(d1Res.body.summary.pledgedUnits).toBe(150);
    expect(d1Res.body.summary.allocatedUnits).toBe(60);
    expect(d1Res.body.summary.fulfillmentRatePercent).toBe(40);
    expect(d1Res.body.summary.partnerNgosSupported).toBe(1);
    expect(d1Res.body.history).toHaveLength(2);

    // Donor 2 only sees their own 1 donation
    const d2Res = await donor2Agent.get('/api/analytics/donor').query({ range: '6m' });
    expect(d2Res.status).toBe(200);
    expect(d2Res.body.summary.totalDonations).toBe(1);
    expect(d2Res.body.summary.partnerNgosSupported).toBe(0);

    // NGO 1 sees 1 approved request (100% approval), 60 allocated units, 1 distributed (100% completion)
    const ngoRes = await ngo1Agent.get('/api/analytics/ngo').query({ range: '6m' });
    expect(ngoRes.status).toBe(200);
    expect(ngoRes.body.summary.submittedRequests).toBe(1);
    expect(ngoRes.body.summary.approvedRequests).toBe(1);
    expect(ngoRes.body.summary.approvalRatePercent).toBe(100);
    expect(ngoRes.body.summary.totalAllocatedUnits).toBe(60);
    expect(ngoRes.body.summary.distributedCount).toBe(1);
    expect(ngoRes.body.summary.distributionCompletionRatePercent).toBe(100);
  });

  it('exports role-scoped CSV reports with formula-injection neutralization and hardened security headers', async () => {
    const { adminAgent, donor1Agent, ngo1Agent } = await seedWorkflowData();

    // Unit check on CSV formula sanitizer
    expect(sanitizeCsvCell('=1+1')).toBe(`"'=1+1"`);
    expect(sanitizeCsvCell('+cmd|calc')).toBe(`"'+cmd|calc"`);
    expect(sanitizeCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);

    // NGO blocked from exporting global donations dataset
    const ngoBlocked = await ngo1Agent
      .get('/api/analytics/export')
      .query({ dataset: 'donations' });
    expect(ngoBlocked.status).toBe(403);

    // Donor blocked from exporting requests dataset
    const donorBlocked = await donor1Agent
      .get('/api/analytics/export')
      .query({ dataset: 'requests' });
    expect(donorBlocked.status).toBe(403);

    // Admin exports donations CSV and dangerous '=' formula title is neutralized
    const csvRes = await adminAgent
      .get('/api/analytics/export')
      .query({ dataset: 'donations', range: '6m' });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['x-content-type-options']).toBe('nosniff');
    expect(csvRes.headers['cache-control']).toBe('no-store');
    expect(csvRes.text).toContain(`"'=SUM(A1:A2) Medical Masks"`);
    expect(csvRes.text).toContain('Organic Rice Packs');

    // Security header audit on API responses
    const adminRes = await adminAgent.get('/api/analytics/admin');
    expect(adminRes.headers['x-powered-by']).toBeUndefined();
    expect(adminRes.headers['x-frame-options']).toBe('DENY');
    expect(adminRes.headers['content-security-policy']).toContain("default-src 'self'");
    expect(adminRes.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(adminRes.headers['cache-control']).toContain('no-store');

    // NoSQL operator & prototype key stripping
    const injectionAttempt = await donor1Agent.post('/api/donations').send({
      title: 'Clean Water Bottles\u0000',
      description: 'Clean sealed bottled drinking water cases for clinics',
      category: 'Food',
      totalQuantity: 10,
      unit: 'cases',
      pickupLocation: 'Hub 9',
      $where: 'sleep(5000)',
      'nested.dot': 'bad',
    });
    expect(injectionAttempt.status).toBe(201);
    expect(injectionAttempt.body.donation.title).toBe('Clean Water Bottles');
  });
});
