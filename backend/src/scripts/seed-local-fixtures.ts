import 'dotenv/config';
import { prisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';

interface FixtureDoctorSpec {
  key: string;
  email: string;
  fullName: string;
  qualification: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  consultationFee: number;
  consultationDurationMin: 15 | 20 | 30;
  city: string;
  area: string;
  pinCode: string;
  practiceLatitude: number;
  practiceLongitude: number;
  verificationStatus: 'APPROVED' | 'PENDING';
  specializationSlugs: string[];
  bioSummary: string;
  availabilityDays: number[];
  startTime: string;
  endTime: string;
}

interface FixturePatientSpec {
  email: string;
  fullName: string;
  phone: string;
}

const SYNTHETIC_BIO_DISCLAIMER =
  'SYNTHETIC TEST PROFILE — Not a real medical practitioner. Created for local ilajsathi.com frontend testing.';

const FIXTURE_DOCTORS: FixtureDoctorSpec[] = [
  {
    key: 'dr1',
    email: 'dr1@g.com',
    fullName: 'Dr. Aarav Sharma (Test)',
    qualification: 'MBBS, MD (Cardiology)',
    registrationNumber: 'SYNTH-TEST-DL-001',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 11,
    consultationFee: 1200,
    consultationDurationMin: 20,
    city: 'Delhi',
    area: 'Hauz Khas',
    pinCode: '110016',
    practiceLatitude: 28.5494,
    practiceLongitude: 77.2001,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['cardiology', 'general-physician'],
    bioSummary: 'Focuses on preventive cardiology and general adult consultations.',
    availabilityDays: [1, 2, 3, 4, 5],
    startTime: '09:30',
    endTime: '13:30',
  },
  {
    key: 'dr2',
    email: 'dr2@g.com',
    fullName: 'Dr. Meera Nair (Test)',
    qualification: 'MBBS, DDVL (Dermatology)',
    registrationNumber: 'SYNTH-TEST-DL-002',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 7,
    consultationFee: 800,
    consultationDurationMin: 15,
    city: 'Delhi',
    area: 'Hauz Khas',
    pinCode: '110016',
    practiceLatitude: 28.5498,
    practiceLongitude: 77.2006,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['dermatology'],
    bioSummary: 'Provides clinical dermatology and skin allergy care.',
    availabilityDays: [1, 3, 5, 6],
    startTime: '10:00',
    endTime: '14:00',
  },
  {
    key: 'dr3',
    email: 'dr3@g.com',
    fullName: 'Dr. Rohan Verma (Test)',
    qualification: 'BDS, MDS (Prosthodontics)',
    registrationNumber: 'SYNTH-TEST-DL-003',
    registrationCouncil: 'Delhi Dental Council (Synthetic Test)',
    experienceYears: 9,
    consultationFee: 600,
    consultationDurationMin: 30,
    city: 'Delhi',
    area: 'Hauz Khas',
    pinCode: '110016',
    practiceLatitude: 28.5489,
    practiceLongitude: 77.1995,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['dentistry'],
    bioSummary: 'Specializes in restorative and preventive dental procedures.',
    availabilityDays: [2, 4, 5, 6],
    startTime: '11:00',
    endTime: '16:00',
  },
  {
    key: 'dr4',
    email: 'dr4@g.com',
    fullName: 'Dr. Ananya Gupta (Test)',
    qualification: 'MBBS, MS (Obstetrics & Gynaecology)',
    registrationNumber: 'SYNTH-TEST-DL-004',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 13,
    consultationFee: 1100,
    consultationDurationMin: 20,
    city: 'Delhi',
    area: 'Saket',
    pinCode: '110017',
    practiceLatitude: 28.5245,
    practiceLongitude: 77.2066,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['gynaecology', 'general-physician'],
    bioSummary: 'Handles women’s health, prenatal care, and general consultations.',
    availabilityDays: [1, 2, 4, 5],
    startTime: '10:00',
    endTime: '14:00',
  },
  {
    key: 'dr5',
    email: 'dr5@g.com',
    fullName: 'Dr. Vikram Sethi (Test)',
    qualification: 'MBBS, MS (Orthopaedics)',
    registrationNumber: 'SYNTH-TEST-DL-005',
    registrationCouncil: 'National Medical Commission (Synthetic Test)',
    experienceYears: 15,
    consultationFee: 1500,
    consultationDurationMin: 30,
    city: 'Delhi',
    area: 'Connaught Place',
    pinCode: '110001',
    practiceLatitude: 28.6315,
    practiceLongitude: 77.2167,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['orthopaedics'],
    bioSummary: 'Treats joint pain, sports injuries, and musculoskeletal conditions.',
    availabilityDays: [1, 2, 3, 5],
    startTime: '14:00',
    endTime: '18:00',
  },
  {
    key: 'dr6',
    email: 'dr6@g.com',
    fullName: 'Dr. Priya Kapoor (Test)',
    qualification: 'MBBS, MD (Paediatrics)',
    registrationNumber: 'SYNTH-TEST-DL-006',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 8,
    consultationFee: 700,
    consultationDurationMin: 15,
    city: 'Delhi',
    area: 'Lajpat Nagar',
    pinCode: '110024',
    practiceLatitude: 28.5677,
    practiceLongitude: 77.2433,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['paediatrics', 'general-physician'],
    bioSummary: 'Offers child wellness checkups, immunization guidance, and primary care.',
    availabilityDays: [1, 2, 3, 4, 6],
    startTime: '09:00',
    endTime: '12:30',
  },
  {
    key: 'dr7',
    email: 'dr7@g.com',
    fullName: 'Dr. Kabir Malhotra (Test)',
    qualification: 'MBBS, MS (Ophthalmology)',
    registrationNumber: 'SYNTH-TEST-DL-007',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 10,
    consultationFee: 900,
    consultationDurationMin: 20,
    city: 'Delhi',
    area: 'Karol Bagh',
    pinCode: '110005',
    practiceLatitude: 28.6519,
    practiceLongitude: 77.1905,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['ophthalmology'],
    bioSummary: 'Performs comprehensive vision exams and anterior segment eye care.',
    availabilityDays: [2, 3, 4, 5, 6],
    startTime: '10:30',
    endTime: '14:30',
  },
  {
    key: 'dr8',
    email: 'dr8@g.com',
    fullName: 'Dr. Neha Joshi (Test)',
    qualification: 'MBBS, MD (Internal Medicine)',
    registrationNumber: 'SYNTH-TEST-DL-008',
    registrationCouncil: 'National Medical Commission (Synthetic Test)',
    experienceYears: 5,
    consultationFee: 450,
    consultationDurationMin: 15,
    city: 'Delhi',
    area: 'Dwarka',
    pinCode: '110075',
    practiceLatitude: 28.5921,
    practiceLongitude: 77.046,
    verificationStatus: 'APPROVED',
    specializationSlugs: ['general-physician', 'dermatology', 'paediatrics'],
    bioSummary: 'Provides family medicine, fever management, and routine health screening.',
    availabilityDays: [1, 2, 3, 4, 5],
    startTime: '16:00',
    endTime: '19:30',
  },
  {
    key: 'dr9',
    email: 'dr9@g.com',
    fullName: 'Dr. Siddharth Rao (Test)',
    qualification: 'MBBS, DM (Cardiology)',
    registrationNumber: 'SYNTH-TEST-DL-009',
    registrationCouncil: 'Delhi Medical Council (Synthetic Test)',
    experienceYears: 6,
    consultationFee: 1000,
    consultationDurationMin: 20,
    city: 'Delhi',
    area: 'Rohini',
    pinCode: '110085',
    practiceLatitude: 28.7495,
    practiceLongitude: 77.0565,
    verificationStatus: 'PENDING',
    specializationSlugs: ['cardiology'],
    bioSummary: 'Pending verification test profile for hypertension and cardiac checkups.',
    availabilityDays: [1, 3, 5],
    startTime: '10:00',
    endTime: '13:00',
  },
  {
    key: 'dr10',
    email: 'dr10@g.com',
    fullName: 'Dr. Tanya Bansal (Test)',
    qualification: 'BDS, MDS (Orthodontics)',
    registrationNumber: 'SYNTH-TEST-DL-010',
    registrationCouncil: 'Delhi Dental Council (Synthetic Test)',
    experienceYears: 4,
    consultationFee: 350,
    consultationDurationMin: 15,
    city: 'Delhi',
    area: 'Vasant Kunj',
    pinCode: '110070',
    practiceLatitude: 28.5293,
    practiceLongitude: 77.1538,
    verificationStatus: 'PENDING',
    specializationSlugs: ['dentistry', 'orthopaedics'],
    bioSummary: 'Pending verification test profile for dental alignment and oral care.',
    availabilityDays: [2, 4, 6],
    startTime: '11:00',
    endTime: '14:00',
  },
];

const FIXTURE_PATIENTS: FixturePatientSpec[] = [
  { email: 'p1@g.com', fullName: 'p1', phone: '+919000000101' },
  { email: 'p2@g.com', fullName: 'p2', phone: '+919000000102' },
];

export function assertLocalFixtureSafety(): { fixturePassword: string } {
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

  const fixturePassword = process.env.LOCAL_FIXTURE_PASSWORD ?? '';
  if (fixturePassword.length < 5) {
    throw new Error(
      'Aborted: LOCAL_FIXTURE_PASSWORD environment variable (min 5 chars) must be provided.',
    );
  }
  return { fixturePassword };
}

async function main() {
  const { fixturePassword } = assertLocalFixtureSafety();

  const admin = await prisma.user.findFirst({
    where: { role: 'ADMIN', accountStatus: 'ACTIVE' },
    select: { id: true, email: true },
  });
  if (!admin) {
    throw new Error('Aborted: No ACTIVE ADMIN account found in ilazsathi_db.');
  }

  const specializations = await prisma.specialization.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, name: true },
  });
  if (specializations.length < 8) {
    throw new Error(`Aborted: Expected 8 active specializations, found ${specializations.length}.`);
  }
  const specBySlug = new Map(specializations.map((s) => [s.slug, s]));

  const allEmails = [
    ...FIXTURE_DOCTORS.map((d) => d.email),
    ...FIXTURE_PATIENTS.map((p) => p.email),
  ];

  const existingPending = await prisma.pendingRegistration.findMany({
    where: { email: { in: allEmails } },
    select: { email: true },
  });
  if (existingPending.length > 0) {
    throw new Error(
      `Aborted: Unrelated pending registrations exist for: ${existingPending.map((p) => p.email).join(', ')}`,
    );
  }

  const existingUsers = await prisma.user.findMany({
    where: { email: { in: allEmails } },
    include: {
      doctorProfile: { select: { registrationNumber: true, bio: true } },
      patientProfile: { select: { fullName: true, phone: true } },
    },
  });
  const existingByEmail = new Map(existingUsers.map((u) => [u.email, u]));

  for (const doc of FIXTURE_DOCTORS) {
    const found = existingByEmail.get(doc.email);
    if (found) {
      const isFixture =
        found.role === 'DOCTOR' &&
        found.doctorProfile?.registrationNumber === doc.registrationNumber &&
        Boolean(found.doctorProfile?.bio?.includes(SYNTHETIC_BIO_DISCLAIMER));
      if (!isFixture) {
        throw new Error(`Aborted: Email ${doc.email} belongs to an unrelated existing account.`);
      }
    }
  }
  for (const pat of FIXTURE_PATIENTS) {
    const found = existingByEmail.get(pat.email);
    if (found) {
      const isFixture =
        found.role === 'PATIENT' &&
        found.patientProfile?.fullName === pat.fullName &&
        found.patientProfile?.phone === pat.phone;
      if (!isFixture) {
        throw new Error(`Aborted: Email ${pat.email} belongs to an unrelated existing account.`);
      }
    }
  }

  const passwordHash = await hashPassword(fixturePassword);
  const now = new Date();
  let createdDoctors = 0;
  let skippedDoctors = 0;
  let createdPatients = 0;
  let skippedPatients = 0;

  for (const doc of FIXTURE_DOCTORS) {
    if (existingByEmail.has(doc.email)) {
      skippedDoctors += 1;
      continue;
    }

    const specIds = doc.specializationSlugs.map((slug) => {
      const spec = specBySlug.get(slug);
      if (!spec) {
        throw new Error(`Missing specialization slug "${slug}" in database.`);
      }
      return spec.id;
    });

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: doc.email,
          passwordHash,
          role: 'DOCTOR',
          accountStatus: 'ACTIVE',
          emailVerifiedAt: now,
        },
        select: { id: true },
      });

      const doctorProfile = await tx.doctorProfile.create({
        data: {
          userId: user.id,
          fullName: doc.fullName,
          qualification: doc.qualification,
          registrationNumber: doc.registrationNumber,
          registrationCouncil: doc.registrationCouncil,
          experienceYears: doc.experienceYears,
          bio: `${SYNTHETIC_BIO_DISCLAIMER} ${doc.bioSummary}`,
          consultationFee: doc.consultationFee,
          consultationDurationMin: doc.consultationDurationMin,
          city: doc.city,
          area: doc.area,
          pinCode: doc.pinCode,
          practiceLatitude: doc.practiceLatitude,
          practiceLongitude: doc.practiceLongitude,
          verificationStatus: doc.verificationStatus,
          lastSubmittedAt: now,
          verifiedAt: doc.verificationStatus === 'APPROVED' ? now : null,
        },
        select: { id: true },
      });

      await tx.doctorSpecialization.createMany({
        data: specIds.map((specializationId) => ({
          doctorId: doctorProfile.id,
          specializationId,
        })),
      });

      await tx.doctorAvailability.createMany({
        data: doc.availabilityDays.map((dayOfWeek) => ({
          doctorId: doctorProfile.id,
          dayOfWeek,
          startTime: doc.startTime,
          endTime: doc.endTime,
          slotDurationMin: doc.consultationDurationMin,
          isActive: true,
        })),
      });

      if (doc.verificationStatus === 'APPROVED') {
        await tx.doctorVerificationReview.create({
          data: {
            doctorId: doctorProfile.id,
            adminUserId: admin.id,
            decision: 'APPROVED',
            notes: `SYNTHETIC TEST FIXTURE (${doc.key}) — Synthetic approval for local UI testing only; not genuine medical credential verification.`,
            decidedAt: now,
          },
        });

        await tx.adminActivityLog.create({
          data: {
            adminUserId: admin.id,
            action: 'DOCTOR_APPROVED',
            targetEntity: 'DoctorProfile',
            targetId: doctorProfile.id,
            summary: `SYNTHETIC TEST FIXTURE — Synthetic approval of ${doc.email} for local UI testing only.`,
            metadata: { syntheticTestFixture: true, doctorKey: doc.key },
          },
        });
      }
    });

    createdDoctors += 1;
  }

  for (const pat of FIXTURE_PATIENTS) {
    if (existingByEmail.has(pat.email)) {
      skippedPatients += 1;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: pat.email,
          passwordHash,
          role: 'PATIENT',
          accountStatus: 'ACTIVE',
          emailVerifiedAt: now,
        },
        select: { id: true },
      });

      await tx.patientProfile.create({
        data: {
          userId: user.id,
          fullName: pat.fullName,
          phone: pat.phone,
        },
      });
    });

    createdPatients += 1;
  }

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        createdDoctors,
        skippedDoctors,
        createdPatients,
        skippedPatients,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
