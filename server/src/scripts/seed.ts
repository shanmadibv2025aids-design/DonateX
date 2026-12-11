import mongoose from 'mongoose';
import { env } from '../config/env';
import { NGO } from '../models/NGO.model';
import { User } from '../models/User.model';
import { logger } from '../utils/logger';

/**
 * CLI bootstrap script for seeding initial DonateX accounts.
 * Reads credentials from environment variables so no secrets are hardcoded.
 */
async function runSeed(): Promise<void> {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required to run the seed script.');
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminName = process.env.SEED_ADMIN_NAME || 'DonateX Platform Admin';

  if (!adminEmail || !adminPassword) {
    throw new Error(
      'Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD environment variables before running seed.'
    );
  }

  await mongoose.connect(env.MONGODB_URI);
  logger.info('Connected to MongoDB for seeding');

  const existingAdmin = await User.findOne({ email: adminEmail.toLowerCase() });
  if (!existingAdmin) {
    await User.create({
      name: adminName,
      email: adminEmail.toLowerCase(),
      password: adminPassword,
      role: 'admin',
      isActive: true,
    });
    logger.info(`Created admin account: ${adminEmail.toLowerCase()}`);
  } else {
    logger.info(`Admin account already exists: ${adminEmail.toLowerCase()}`);
  }

  const donorEmail = process.env.SEED_DONOR_EMAIL;
  const donorPassword = process.env.SEED_DONOR_PASSWORD;
  if (donorEmail && donorPassword) {
    const existingDonor = await User.findOne({ email: donorEmail.toLowerCase() });
    if (!existingDonor) {
      await User.create({
        name: process.env.SEED_DONOR_NAME || 'Community Donor',
        email: donorEmail.toLowerCase(),
        password: donorPassword,
        role: 'donor',
        phone: '+1-555-0101',
        address: '100 Charity Way',
        isActive: true,
      });
      logger.info(`Created donor account: ${donorEmail.toLowerCase()}`);
    }
  }

  const ngoEmail = process.env.SEED_NGO_EMAIL;
  const ngoPassword = process.env.SEED_NGO_PASSWORD;
  if (ngoEmail && ngoPassword) {
    const existingNgoUser = await User.findOne({ email: ngoEmail.toLowerCase() });
    if (!existingNgoUser) {
      const ngoUser = await User.create({
        name: process.env.SEED_NGO_NAME || 'Hope Relief Coordinator',
        email: ngoEmail.toLowerCase(),
        password: ngoPassword,
        role: 'ngo',
        phone: '+1-555-0202',
        address: '250 Relief Ave',
        isActive: true,
      });
      await NGO.create({
        user: ngoUser._id,
        organizationName: process.env.SEED_NGO_ORG || 'Hope Relief Foundation',
        registrationNumber: process.env.SEED_NGO_REG || 'NGO-2026-001',
        contactEmail: ngoEmail.toLowerCase(),
        contactPhone: '+1-555-0202',
        address: '250 Relief Ave',
        mission: 'Delivering essential food, medical supplies, and educational kits to underserved communities.',
        verificationStatus: 'verified',
      });
      logger.info(`Created verified NGO account: ${ngoEmail.toLowerCase()}`);
    }
  }

  await mongoose.disconnect();
  logger.info('Seed completed');
}

runSeed().catch(async (error) => {
  logger.error('Seed failed', { error });
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
