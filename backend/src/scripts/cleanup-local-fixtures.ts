import 'dotenv/config';
import { prisma } from '../config/prisma.js';

const SYNTHETIC_BIO_DISCLAIMER =
  'SYNTHETIC TEST PROFILE — Not a real medical practitioner. Created for local ilajsathi.com frontend testing.';

const FIXTURE_DOCTOR_EMAILS = new Map<string, string>([
  ['dr1@g.com', 'SYNTH-TEST-DL-001'],
  ['dr2@g.com', 'SYNTH-TEST-DL-002'],
  ['dr3@g.com', 'SYNTH-TEST-DL-003'],
  ['dr4@g.com', 'SYNTH-TEST-DL-004'],
  ['dr5@g.com', 'SYNTH-TEST-DL-005'],
  ['dr6@g.com', 'SYNTH-TEST-DL-006'],
  ['dr7@g.com', 'SYNTH-TEST-DL-007'],
  ['dr8@g.com', 'SYNTH-TEST-DL-008'],
  ['dr9@g.com', 'SYNTH-TEST-DL-009'],
  ['dr10@g.com', 'SYNTH-TEST-DL-010'],
]);

const FIXTURE_PATIENTS = new Map<string, { fullName: string; phone: string }>([
  ['p1@g.com', { fullName: 'p1', phone: '+919000000101' }],
  ['p2@g.com', { fullName: 'p2', phone: '+919000000102' }],
]);

function assertLocalCleanupSafety(): void {
  if (process.env.ENABLE_LOCAL_TEST_FIXTURES !== 'true') {
    throw new Error('Aborted: ENABLE_LOCAL_TEST_FIXTURES=true is required.');
  }
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'production' || nodeEnv !== 'development') {
    throw new Error(`Aborted: NODE_ENV must be development (received "${nodeEnv}").`);
  }
  const dbUrl = process.env.DATABASE_URL ?? '';
  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error('Aborted: DATABASE_URL is missing or invalid.');
  }
  const dbName = parsed.pathname.replace(/^\//, '');
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(`Aborted: DATABASE_URL host must be localhost or 127.0.0.1 (got "${parsed.hostname}").`);
  }
  if (dbName !== 'ilazsathi_db') {
    throw new Error(`Aborted: DATABASE_URL database must be ilazsathi_db (got "${dbName}").`);
  }
}

async function main() {
  assertLocalCleanupSafety();

  const allEmails = [...FIXTURE_DOCTOR_EMAILS.keys(), ...FIXTURE_PATIENTS.keys()];
  const users = await prisma.user.findMany({
    where: { email: { in: allEmails } },
    include: {
      doctorProfile: { select: { id: true, registrationNumber: true, bio: true } },
      patientProfile: { select: { id: true, fullName: true, phone: true } },
    },
  });

  let deletedDoctors = 0;
  let deletedPatients = 0;

  for (const user of users) {
    const expectedReg = FIXTURE_DOCTOR_EMAILS.get(user.email);
    if (expectedReg) {
      if (
        user.role !== 'DOCTOR' ||
        !user.doctorProfile ||
        user.doctorProfile.registrationNumber !== expectedReg ||
        !user.doctorProfile.bio?.includes(SYNTHETIC_BIO_DISCLAIMER)
      ) {
        throw new Error(`Refusing to delete non-fixture user ${user.email}.`);
      }

      const doctorId = user.doctorProfile.id;
      await prisma.$transaction(async (tx) => {
        await tx.doctorReview.deleteMany({ where: { doctorId } });
        await tx.appointment.deleteMany({ where: { doctorId } });
        await tx.doctorAvailability.deleteMany({ where: { doctorId } });
        await tx.doctorDocument.deleteMany({ where: { doctorId } });
        await tx.doctorVerificationReview.deleteMany({ where: { doctorId } });
        await tx.doctorSpecialization.deleteMany({ where: { doctorId } });
        await tx.adminActivityLog.deleteMany({
          where: { targetEntity: 'DoctorProfile', targetId: doctorId },
        });
        await tx.doctorProfile.delete({ where: { id: doctorId } });
        await tx.authToken.deleteMany({ where: { userId: user.id } });
        await tx.authSession.deleteMany({ where: { userId: user.id } });
        await tx.user.delete({ where: { id: user.id } });
      });
      deletedDoctors += 1;
      continue;
    }

    const expectedPat = FIXTURE_PATIENTS.get(user.email);
    if (expectedPat) {
      if (
        user.role !== 'PATIENT' ||
        !user.patientProfile ||
        user.patientProfile.fullName !== expectedPat.fullName ||
        user.patientProfile.phone !== expectedPat.phone
      ) {
        throw new Error(`Refusing to delete non-fixture user ${user.email}.`);
      }

      const patientId = user.patientProfile.id;
      await prisma.$transaction(async (tx) => {
        await tx.doctorReview.deleteMany({ where: { patientId } });
        await tx.appointment.deleteMany({ where: { patientId } });
        await tx.patientProfile.delete({ where: { id: patientId } });
        await tx.authToken.deleteMany({ where: { userId: user.id } });
        await tx.authSession.deleteMany({ where: { userId: user.id } });
        await tx.user.delete({ where: { id: user.id } });
      });
      deletedPatients += 1;
    }
  }

  console.log(JSON.stringify({ status: 'ok', deletedDoctors, deletedPatients }, null, 2));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
