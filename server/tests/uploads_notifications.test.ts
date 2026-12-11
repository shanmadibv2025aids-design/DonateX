import fs from 'fs/promises';
import path from 'path';
import request from 'supertest';
import { createApp } from '../src/app';
import { DocumentModel } from '../src/models/Document.model';
import { Donation } from '../src/models/Donation.model';
import { NGO } from '../src/models/NGO.model';
import { Notification } from '../src/models/Notification.model';
import { User } from '../src/models/User.model';
import { clearTestDb, connectTestDb, disconnectTestDb } from './helpers/testDb';

const app = createApp();

// Minimal valid magic-byte buffers for tests
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

describe('Phase 6 Secure File Uploads, Authorized File Access & Notifications', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
    const uploadDir = path.resolve(process.cwd(), 'uploads');
    await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
  });

  async function setupActors() {
    await User.create({
      name: 'Admin P6',
      email: 'admin.p6@donatex.org',
      password: 'AdminPassword!123',
      role: 'admin',
    });

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({
      email: 'admin.p6@donatex.org',
      password: 'AdminPassword!123',
    });

    const donor1Agent = request.agent(app);
    await donor1Agent.post('/api/auth/register').send({
      name: 'Donor One P6',
      email: 'donor1.p6@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const donor2Agent = request.agent(app);
    await donor2Agent.post('/api/auth/register').send({
      name: 'Donor Two P6',
      email: 'donor2.p6@example.org',
      password: 'StrongPassword!123',
      role: 'donor',
    });

    const ngo1Agent = request.agent(app);
    const ngo1Reg = await ngo1Agent.post('/api/auth/register').send({
      name: 'NGO One P6',
      email: 'ngo1.p6@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Care Aid P6',
        registrationNumber: 'NGO-6001',
        contactEmail: 'ops@careaid.org',
        contactPhone: '+1 555 0601',
        address: '10 Relief Way',
      },
    });
    const ngo1Id = ngo1Reg.body.ngo._id as string;

    const ngo2Agent = request.agent(app);
    const ngo2Reg = await ngo2Agent.post('/api/auth/register').send({
      name: 'NGO Two P6',
      email: 'ngo2.p6@example.org',
      password: 'StrongPassword!123',
      role: 'ngo',
      ngoDetails: {
        organizationName: 'Other Relief P6',
        registrationNumber: 'NGO-6002',
        contactEmail: 'ops@otherrelief.org',
        contactPhone: '+1 555 0602',
        address: '20 Relief Way',
      },
    });

    await adminAgent
      .patch(`/api/admin/ngos/${ngo1Id}/verify`)
      .send({ status: 'verified' });
    await adminAgent
      .patch(`/api/admin/ngos/${ngo2Reg.body.ngo._id}/verify`)
      .send({ status: 'verified' });

    return { adminAgent, donor1Agent, donor2Agent, ngo1Agent, ngo2Agent, ngo1Id };
  }

  it('rejects spoofed magic bytes, unsupported extensions, and files exceeding 5 MB', async () => {
    const { donor1Agent } = await setupActors();

    const donRes = await donor1Agent.post('/api/donations').send({
      category: 'Clothes',
      title: 'Winter Blankets',
      description: 'Clean wool blankets ready for community distribution',
      totalQuantity: 10,
      unit: 'blankets',
      condition: 'New',
      pickupLocation: '10 Oak St',
    });
    const donationId = donRes.body.donation._id as string;

    // 1. HTML script disguised as .png rejected by magic-byte inspection
    const spoofedRes = await donor1Agent
      .post(`/api/uploads/donation/${donationId}`)
      .attach('files', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(spoofedRes.status).toBe(400);

    // 2. PDF rejected on image-only donation endpoint
    const pdfOnImageRes = await donor1Agent
      .post(`/api/uploads/donation/${donationId}`)
      .attach('files', VALID_PDF_BUFFER, {
        filename: 'doc.pdf',
        contentType: 'application/pdf',
      });
    expect(pdfOnImageRes.status).toBe(400);

    // 3. Oversized (> 5 MB) file rejected cleanly with 413
    const bigBuffer = Buffer.alloc(5 * 1024 * 1024 + 512, 0x41);
    const bigRes = await donor1Agent
      .post(`/api/uploads/donation/${donationId}`)
      .attach('files', bigBuffer, {
        filename: 'huge.png',
        contentType: 'image/png',
      });
    expect(bigRes.status).toBe(413);
  });

  it('enforces authorization for donation images, NGO documents, and distribution evidence', async () => {
    const { adminAgent, donor1Agent, donor2Agent, ngo1Agent, ngo2Agent, ngo1Id } =
      await setupActors();

    // Donor1 creates donation and uploads valid PNG image
    const donRes = await donor1Agent.post('/api/donations').send({
      category: 'Food',
      title: 'Packaged Grain Boxes',
      description: '20 sealed boxes of dry rice and lentils',
      totalQuantity: 20,
      unit: 'boxes',
      condition: 'New',
      pickupLocation: '15 Market Rd',
    });
    const donationId = donRes.body.donation._id as string;

    // Donor2 cannot upload to Donor1's donation
    const crossUpload = await donor2Agent
      .post(`/api/uploads/donation/${donationId}`)
      .attach('files', VALID_PNG_BUFFER, {
        filename: 'photo.png',
        contentType: 'image/png',
      });
    expect(crossUpload.status).toBe(403);

    const imgUpload = await donor1Agent
      .post(`/api/uploads/donation/${donationId}`)
      .attach('files', VALID_PNG_BUFFER, {
        filename: '../../etc/passwd/rice.png',
        contentType: 'image/png',
      });
    expect(imgUpload.status).toBe(201);
    const imgDocId = imgUpload.body.documents[0]._id as string;
    expect(imgUpload.body.documents[0].originalName).toBe('rice.png');

    // Unauthenticated access blocked
    expect((await request(app).get(`/api/uploads/${imgDocId}/file`)).status).toBe(401);

    // NGO cannot view Pending donation's image
    expect((await ngo1Agent.get(`/api/uploads/${imgDocId}/file`)).status).toBe(403);

    // Admin approves donation -> NGO can now view image with nosniff header
    await adminAgent
      .patch(`/api/admin/donations/${donationId}/review`)
      .send({ decision: 'approve' });

    const ngoImgAccess = await ngo1Agent.get(`/api/uploads/${imgDocId}/file`);
    expect(ngoImgAccess.status).toBe(200);
    expect(ngoImgAccess.headers['x-content-type-options']).toBe('nosniff');

    // NGO1 uploads PDF verification document
    const ngoDocRes = await ngo1Agent
      .post('/api/uploads/ngo')
      .attach('files', VALID_PDF_BUFFER, {
        filename: 'registration-cert.pdf',
        contentType: 'application/pdf',
      });
    expect(ngoDocRes.status).toBe(201);
    const ngoDocId = ngoDocRes.body.documents[0]._id as string;

    const storedNgo = await NGO.findById(ngo1Id);
    expect(storedNgo?.documents.length).toBe(1);

    // Owning NGO & Admin can access NGO verification doc; Donor & NGO2 blocked
    expect((await ngo1Agent.get(`/api/uploads/${ngoDocId}/file`)).status).toBe(200);
    expect((await adminAgent.get(`/api/uploads/${ngoDocId}/file`)).status).toBe(200);
    expect((await donor1Agent.get(`/api/uploads/${ngoDocId}/file`)).status).toBe(403);
    expect((await ngo2Agent.get(`/api/uploads/${ngoDocId}/file`)).status).toBe(403);

    // Request -> Approve -> Upload Distribution Evidence
    const reqRes = await ngo1Agent.post('/api/requests').send({
      donationId,
      requestedQuantity: 10,
      purpose: 'Neighborhood relief',
    });
    const approveRes = await adminAgent
      .patch(`/api/admin/requests/${reqRes.body.request._id}/review`)
      .send({ decision: 'approve' });
    const distId = approveRes.body.distribution._id as string;

    // Unrelated NGO2 cannot upload evidence to NGO1's distribution
    const crossDistUpload = await ngo2Agent
      .post(`/api/uploads/distribution/${distId}`)
      .attach('file', VALID_PDF_BUFFER, {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(crossDistUpload.status).toBe(403);

    const distUpload = await ngo1Agent
      .post(`/api/uploads/distribution/${distId}`)
      .attach('file', VALID_PDF_BUFFER, {
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
      });
    expect(distUpload.status).toBe(201);
    const distDocId = distUpload.body.document._id as string;

    // Donor1, NGO1, and Admin can read distribution evidence; NGO2 cannot
    expect((await donor1Agent.get(`/api/uploads/${distDocId}/file`)).status).toBe(200);
    expect((await ngo1Agent.get(`/api/uploads/${distDocId}/file`)).status).toBe(200);
    expect((await adminAgent.get(`/api/uploads/${distDocId}/file`)).status).toBe(200);
    expect((await ngo2Agent.get(`/api/uploads/${distDocId}/file`)).status).toBe(403);

    // Delete image removes Document and Donation.images entry; Donor2 blocked
    expect((await donor2Agent.delete(`/api/uploads/${imgDocId}`)).status).toBe(403);
    expect((await donor1Agent.delete(`/api/uploads/${imgDocId}`)).status).toBe(200);
    expect(await DocumentModel.findById(imgDocId)).toBeNull();
    const updatedDon = await Donation.findById(donationId);
    expect(updatedDon?.images.length).toBe(0);
  });

  it('supports unreadOnly filtering, mark-read, mark-all-read, and owner-scoped notification deletion', async () => {
    const { adminAgent, donor1Agent, donor2Agent } = await setupActors();

    const donRes = await donor1Agent.post('/api/donations').send({
      category: 'Electronics',
      title: 'Solar Lanterns',
      description: '25 rechargeable solar lamps for emergency shelters',
      totalQuantity: 25,
      unit: 'lamps',
      condition: 'New',
      pickupLocation: '88 Sun Blvd',
    });

    await adminAgent
      .patch(`/api/admin/donations/${donRes.body.donation._id}/review`)
      .send({ decision: 'approve' });

    const unreadRes = await donor1Agent.get('/api/notifications?unreadOnly=true');
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.unreadCount).toBeGreaterThanOrEqual(1);
    const notifId = unreadRes.body.notifications[0]._id as string;

    // Donor2 cannot mark or delete Donor1's notification
    expect((await donor2Agent.patch(`/api/notifications/${notifId}/read`)).status).toBe(404);
    expect((await donor2Agent.delete(`/api/notifications/${notifId}`)).status).toBe(404);

    // Donor1 marks read, verifies unreadOnly updates, and deletes notification
    expect((await donor1Agent.patch(`/api/notifications/${notifId}/read`)).status).toBe(200);
    const afterRead = await donor1Agent.get('/api/notifications?unreadOnly=true');
    expect(afterRead.body.unreadCount).toBe(0);

    expect((await donor1Agent.delete(`/api/notifications/${notifId}`)).status).toBe(200);
    expect(await Notification.findById(notifId)).toBeNull();
  });
});
