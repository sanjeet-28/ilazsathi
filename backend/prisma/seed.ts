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
  const rawEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const rawPassword = process.env.ADMIN_PASSWORD;

  if (!rawEmail || !rawPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be configured in backend/.env.');
  }

  if (rawEmail === 'admin@example.com' || rawPassword.includes('REPLACE_WITH')) {
    throw new Error('Placeholder ADMIN credentials detected in backend/.env. Aborting.');
  }

  if (
    rawPassword.length < 12 ||
    !/[A-Z]/.test(rawPassword) ||
    !/[a-z]/.test(rawPassword) ||
    !/[0-9]/.test(rawPassword)
  ) {
    throw new Error(
      'ADMIN_PASSWORD must be at least 12 characters and include uppercase, lowercase, and numeric characters.',
    );
  }

  const existingByEmail = await prisma.user.findUnique({
    where: { email: rawEmail },
    select: { id: true, role: true },
  });

  if (existingByEmail && existingByEmail.role !== 'ADMIN') {
    throw new Error('Configured ADMIN_EMAIL belongs to a non-admin account. Aborting.');
  }

  const existingAdmin = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true },
  });

  if (existingAdmin && !existingByEmail) {
    throw new Error(
      'Another ADMIN account already exists under a different email. Aborting to prevent creating a second admin.',
    );
  }

  const adminPasswordHash = existingByEmail ? null : await hashPassword(rawPassword);

  await prisma.$transaction(async (tx) => {
    for (const spec of INITIAL_SPECIALIZATIONS) {
      await tx.specialization.upsert({
        where: { slug: spec.slug },
        update: { name: spec.name, isActive: true },
        create: { name: spec.name, slug: spec.slug, isActive: true },
      });
    }

    if (!existingByEmail && adminPasswordHash) {
      await tx.user.create({
        data: {
          email: rawEmail,
          passwordHash: adminPasswordHash,
          role: 'ADMIN',
          accountStatus: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
        select: { id: true },
      });
    }
  });

  console.log(`Seeded ${INITIAL_SPECIALIZATIONS.length} specializations.`);
  if (existingByEmail) {
    console.log('Initial ADMIN account already exists; existing credentials preserved.');
  } else {
    console.log('Initial ADMIN account created.');
  }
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
