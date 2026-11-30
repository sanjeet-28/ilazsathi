import 'dotenv/config';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';

const INITIAL_SPECIALIZATIONS = [
  { name: 'General Physician', slug: 'general-physician' },
  { name: 'Dentistry', slug: 'dentistry' },
  { name: 'Dermatology', slug: 'dermatology' },
  { name: 'Cardiology', slug: 'cardiology' },
  { name: 'Orthopaedics', slug: 'orthopaedics' },
  { name: 'Paediatrics', slug: 'paediatrics' },
  { name: 'Gynaecology', slug: 'gynaecology' },
  { name: 'Ophthalmology', slug: 'ophthalmology' },
] as const;

async function seed(): Promise<void> {
  for (const spec of INITIAL_SPECIALIZATIONS) {
    await prisma.specialization.upsert({
      where: { slug: spec.slug },
      update: { name: spec.name, isActive: true },
      create: { name: spec.name, slug: spec.slug, isActive: true },
    });
  }
  console.log(`Seeded ${INITIAL_SPECIALIZATIONS.length} specializations.`);

  const rawEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const rawPassword = process.env.ADMIN_PASSWORD;

  if (!rawEmail || !rawPassword) {
    console.log('ADMIN_EMAIL or ADMIN_PASSWORD not set; skipping initial admin creation.');
    return;
  }

  if (rawPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: rawEmail },
    select: { id: true, role: true },
  });

  if (existingUser) {
    if (existingUser.role !== 'ADMIN') {
      throw new Error('Configured ADMIN_EMAIL belongs to a non-admin account. Aborting.');
    }
    console.log('Initial ADMIN account already exists; leaving existing credentials untouched.');
    return;
  }

  const passwordHash = await hashPassword(rawPassword);
  await prisma.user.create({
    data: {
      email: rawEmail,
      passwordHash,
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  });

  console.log('Initial ADMIN account created.');
}

seed()
  .catch((err) => {
    const message = err instanceof Error ? err.message : 'Seed failed';
    console.error(`Seed error: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
