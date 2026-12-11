import request from 'supertest';
import { createApp } from '../src/app';
import { ActivityLog } from '../src/models/ActivityLog.model';
import { Donation } from '../src/models/Donation.model';
import { User } from '../src/models/User.model';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

describe('Phase 4 Donation Management, Categories, Validation & Lifecycle API', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  async function setupActors() {
    await User.create({
      name: 'Admin User',
      email: 'admin.p4@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin.p4@donatex.org',
      password: 'AdminPassword!123',
    });

    const donor1Agent = request.agent(app);
    await donor1Agent.post('/api/auth/register').send({
      name: 'Donor One',
      email: 'donor1.p4@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const donor2Agent = request.agent(app);
    await donor2Agent.post('/api/auth/register').send({
      name: 'Donor Two',
      email: 'donor2.p4@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const ngoAgent = request.agent(app);
    const ngoReg = await ngoAgent.post('/api/auth/register').send({
      name: 'NGO Coordinator',
      email: 'ngo.p4@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Relief Corp',
        registrationNumber: 'NGO-4001',
        contactEmail: 'ops@reliefcorp.org',
        contactPhone: '+1 555 0400',
        address: '400 Aid Blvd',
      },
    });
    await adminAgent
      .patch(`/api/admin/ngos/${ngoReg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    return { adminAgent, donor1Agent, donor2Agent, ngoAgent };
  }

  it('seeds default 6 categories and enforces Admin-only category CRUD', async () => {
    const { adminAgent, donor1Agent } = await setupActors();

    const listRes = await donor1Agent.get('/api/categories');
    expect(listRes.status).toBe(200);
    const names = listRes.body.categories.map((c: { name: string }) => c.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Food',
        'Clothes',
        'Books and Education',
        'Medical Supplies',
        'Electronics',
        'Other',
      ])
    );

    // Donor blocked from creating category
    const donorCreate = await donor1Agent.post('/api/categories').send({
      name: 'Restricted Category',
    });
    expect(donorCreate.status).toBe(403);

    // Admin creates, updates, and deletes custom category
    const adminCreate = await adminAgent.post('/api/categories').send({
      name: 'Hygiene Kits',
      description: 'Sanitation and personal care packs',
      requiresExpiry: true,
    });
    expect(adminCreate.status).toBe(201);
    const catId = adminCreate.body.category._id as string;

    const adminUpdate = await adminAgent.patch(`/api/categories/${catId}`).send({
      description: 'Updated sanitation supplies',
    });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.category.description).toBe('Updated sanitation supplies');

    const adminDelete = await adminAgent.delete(`/api/categories/${catId}`);
    expect(adminDelete.status).toBe(200);
  });

  it('validates donation payloads, rejects past expiry dates, and blocks status mass assignment', async () => {
    const { donor1Agent } = await setupActors();

    // Past expiry rejected
    const pastDateRes = await donor1Agent.post('/api/donations').send({
      category: 'Food',
      title: 'Canned Beans',
      description: '24-pack canned black beans',
      totalQuantity: 10,
      unit: 'cases',
      condition: 'New',
      expiryDate: '2020-01-01',
      pickupLocation: '100 Main St',
    });
    expect(pastDateRes.status).toBe(400);

    // Unknown/inactive category rejected
    const badCatRes = await donor1Agent.post('/api/donations').send({
      category: 'NonExistentCategory',
      title: 'Mystery Box',
      description: 'Some items in a box',
      totalQuantity: 5,
      unit: 'boxes',
      condition: 'Good',
      pickupLocation: '100 Main St',
    });
    expect(badCatRes.status).toBe(400);

    // Mass-assignment of status on create stays Pending
    const createRes = await donor1Agent.post('/api/donations').send({
      category: 'Medical Supplies',
      title: 'First Aid Trauma Kits',
      description: 'Sterile bandages, antiseptic wipes, and gauze rolls',
      totalQuantity: 15,
      unit: 'kits',
      condition: 'New',
      status: 'Available',
      pickupLocation: '125 Oak St, Austin',
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.donation.status).toBe('Pending');
    const donationId = createRes.body.donation._id as string;

    // Donor cannot mass-assign status on PATCH
    const massAssignPatch = await donor1Agent.patch(`/api/donations/${donationId}`).send({
      status: 'Available',
    });
    expect(massAssignPatch.status).toBe(403);

    // Donor cannot call lifecycle status endpoint
    const donorStatusCall = await donor1Agent.patch(`/api/donations/${donationId}/status`).send({
      status: 'Available',
    });
    expect(donorStatusCall.status).toBe(403);
  });

  it('enforces full lifecycle transitions and rejects invalid transitions', async () => {
    const { adminAgent, donor1Agent, donor2Agent, ngoAgent } = await setupActors();

    const futureDate = new Date();
    futureDate.setUTCDate(futureDate.getUTCDate() + 4);

    const createRes = await donor1Agent.post('/api/donations').send({
      category: 'Books and Education',
      title: 'STEM Textbook Bundle',
      description: 'High school math and science workbooks in great condition',
      totalQuantity: 30,
      unit: 'books',
      condition: 'Like New',
      expiryDate: futureDate.toISOString().slice(0, 10),
      pickupLocation: '200 Library Ave',
    });
    expect(createRes.status).toBe(201);
    const donationId = createRes.body.donation._id as string;

    // Donor 2 cannot view or delete Donor 1's donation
    expect((await donor2Agent.get(`/api/donations/${donationId}`)).status).toBe(403);
    expect((await donor2Agent.delete(`/api/donations/${donationId}`)).status).toBe(403);

    // NGO cannot see Pending donation
    const ngoBeforeApprove = await ngoAgent.get('/api/donations');
    expect(ngoBeforeApprove.body.donations.length).toBe(0);

    // Invalid jump Pending -> Distributed must fail
    const invalidJump = await adminAgent
      .patch(`/api/donations/${donationId}/status`)
      .send({ status: 'Distributed' });
    expect(invalidJump.status).toBe(400);

    // Valid sequential transitions: Pending -> Approved -> Available -> Requested -> Allocated -> Ready for Collection -> Collected -> Distributed
    for (const nextStatus of [
      'Approved',
      'Available',
      'Requested',
      'Allocated',
      'Ready for Collection',
      'Collected',
      'Distributed',
    ]) {
      const stepRes = await adminAgent
        .patch(`/api/donations/${donationId}/status`)
        .send({ status: nextStatus, note: `Moved to ${nextStatus}` });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.donation.status).toBe(nextStatus);
    }

    // Terminal state Distributed cannot transition back to Pending
    const reopenDistributed = await adminAgent
      .patch(`/api/donations/${donationId}/status`)
      .send({ status: 'Pending' });
    expect(reopenDistributed.status).toBe(400);

    // Check statusHistory persisted all 8 states
    const detailRes = await adminAgent.get(`/api/donations/${donationId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.donation.statusHistory.length).toBe(8);
    expect(detailRes.body.allowedNextStatuses).toEqual([]);

    // Check Rejected terminal state blocks further transitions
    const secondCreate = await donor1Agent.post('/api/donations').send({
      category: 'Electronics',
      title: 'Refurbished Tablets',
      description: '10 Android tablets for student homework access',
      totalQuantity: 10,
      unit: 'devices',
      condition: 'Good',
      pickupLocation: '50 Tech Park',
    });
    const secondId = secondCreate.body.donation._id as string;

    const rejectRes = await adminAgent
      .patch(`/api/donations/${secondId}/status`)
      .send({ status: 'Rejected', note: 'Missing safety check' });
    expect(rejectRes.status).toBe(200);

    const reopenRejected = await adminAgent
      .patch(`/api/donations/${secondId}/status`)
      .send({ status: 'Available' });
    expect(reopenRejected.status).toBe(400);

    const logs = await ActivityLog.find({ action: 'DONATION_STATUS_CHANGED' });
    expect(logs.length).toBeGreaterThanOrEqual(8);
  });

  it('supports search, filtering, sorting, pagination, and hides expired items from NGO browse', async () => {
    const { adminAgent, donor1Agent, ngoAgent } = await setupActors();

    const soonDate = new Date();
    soonDate.setUTCDate(soonDate.getUTCDate() + 3);
    const laterDate = new Date();
    laterDate.setUTCDate(laterDate.getUTCDate() + 30);

    const d1 = await donor1Agent.post('/api/donations').send({
      category: 'Food',
      title: 'Fresh Produce Crates',
      description: 'Locally grown vegetables and fruits',
      totalQuantity: 40,
      unit: 'crates',
      condition: 'New',
      expiryDate: soonDate.toISOString().slice(0, 10),
      pickupLocation: 'North Farm Hub',
    });
    const d2 = await donor1Agent.post('/api/donations').send({
      category: 'Clothes',
      title: 'Winter Jackets',
      description: 'Warm insulated coats for adults and children',
      totalQuantity: 100,
      unit: 'coats',
      condition: 'Like New',
      expiryDate: laterDate.toISOString().slice(0, 10),
      pickupLocation: 'South Warehouse',
    });

    await adminAgent
      .patch(`/api/donations/${d1.body.donation._id}/status`)
      .send({ status: 'Available' });
    await adminAgent
      .patch(`/api/donations/${d2.body.donation._id}/status`)
      .send({ status: 'Available' });

    // Create an expired item directly in DB to verify NGO browse excludes it
    const pastDate = new Date();
    pastDate.setUTCDate(pastDate.getUTCDate() - 2);
    await Donation.create({
      donor: d1.body.donation.donor,
      category: 'Food',
      title: 'Expired Milk Cartons',
      description: 'Expired dairy batch',
      totalQuantity: 10,
      remainingQuantity: 10,
      unit: 'cartons',
      condition: 'Fair',
      expiryDate: pastDate,
      pickupLocation: 'Old Depot',
      status: 'Available',
    });

    const ngoBrowse = await ngoAgent.get('/api/donations?sortBy=remainingQuantity&sortOrder=desc');
    expect(ngoBrowse.status).toBe(200);
    expect(ngoBrowse.body.donations.length).toBe(2);
    expect(ngoBrowse.body.donations[0].title).toBe('Winter Jackets');

    const expiringOnly = await ngoAgent.get('/api/donations?expiringSoon=true');
    expect(expiringOnly.status).toBe(200);
    expect(expiringOnly.body.donations.length).toBe(1);
    expect(expiringOnly.body.donations[0].title).toBe('Fresh Produce Crates');

    const searchRes = await ngoAgent.get('/api/donations?q=Warehouse');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.donations.length).toBe(1);
    expect(searchRes.body.donations[0].title).toBe('Winter Jackets');
  });
});
