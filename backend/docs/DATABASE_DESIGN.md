# ilajsathi.com — Database Design & Business Rules

## 1. Overview
- **Database**: MySQL 8.0 (`ilazsathi_db`)
- **ORM**: Prisma ORM `7.10.1` (`prisma-client` generator, `prisma.config.ts`)
- **Primary Keys**: `String @id @default(uuid()) @db.VarChar(36)` to prevent sequential ID enumeration in public APIs.

## 2. Core Entities & Relationships
- **`User`** (`1:1` `PatientProfile`, `1:1` `DoctorProfile`, `1:N` `AuthSession`, `1:N` `DoctorVerificationReview`, `1:N` `AdminActivityLog`):
  - Enforces unique `email` and single `UserRole` (`PATIENT | DOCTOR | ADMIN`) per account.
  - `accountStatus` (`ACTIVE | SUSPENDED`) controls account access independently of verification.
- **`PatientProfile`** (`N:1` `User`, `1:N` `Appointment`):
  - Minimal MVP fields: `fullName`, `phone`. No medical records or prescriptions.
- **`DoctorProfile`** (`N:1` `User`, `M:N` `Specialization` via `DoctorSpecialization`, `1:N` `DoctorDocument`, `1:N` `DoctorVerificationReview`, `1:N` `DoctorAvailability`, `1:N` `Appointment`):
  - Primary practice location uses structured fields: `city`, `area`, `pinCode` (multi-clinic support is deferred as a future extension).
  - `registrationNumber` + `registrationCouncil` are unique together.
  - `verificationStatus` (`PENDING | APPROVED | REJECTED | SUSPENDED`) defaults to `PENDING`, with `lastSubmittedAt` tracking initial submission and resubmissions.
- **`Specialization`** (`M:N` `DoctorProfile` via `DoctorSpecialization`):
  - Initial specialization catalog: `General Physician`, `Dentistry`, `Dermatology`, `Cardiology`, `Orthopaedics`, `Paediatrics`, `Gynaecology`, `Ophthalmology`.
- **`DoctorDocument`**:
  - Stores private metadata only (`storageKey`, `originalFilename`, `mimeType`, `fileSizeBytes`, `documentType`, `reviewStatus`).
  - `onDelete: Restrict` preserves auditability. Files must never be placed in public web roots or exposed via public URLs.
- **`DoctorVerificationReview`**:
  - Immutable decision history (`doctorId`, `adminUserId`, `decision`, `notes`, `decidedAt`) with `onDelete: Restrict` so previous review history is preserved when a rejected doctor resubmits.
- **`DoctorAvailability`**:
  - Weekly schedule windows (`dayOfWeek` 0–6, `startTime`, `endTime`, `slotDurationMin`, `isActive`), allowing multiple windows per day.
- **`Appointment`**:
  - Links `PatientProfile` and `DoctorProfile` with `onDelete: Restrict` so appointment history cannot be accidentally cascade-deleted.
  - Defaults to `PENDING` and requires doctor confirmation (`confirmedAt`).
  - Tracks `cancelledByRole`, `cancelledAt`, `cancellationReason`, and `completedAt`.
  - **Timezone convention**: All `scheduledStart` and `scheduledEnd` timestamps are stored in **UTC** (`DateTime`) in MySQL and interpreted/displayed in **`Asia/Kolkata`** (`IST`) for Indian users.
- **`AuthSession`**:
  - Stores hashed refresh tokens (`refreshTokenHash` unique), `expiresAt`, and `revokedAt` (never plaintext tokens).
- **`AdminActivityLog`**:
  - Records administrative actions (`DOCTOR_APPROVED`, `DOCTOR_REJECTED`, `DOCTOR_SUSPENDED`, `DOCTOR_REACTIVATED`, `DOCUMENT_REVIEWED`, `OTHER`) without storing passwords or tokens.

## 3. Confirmed Business Rules
1. New appointments default to `PENDING` and require doctor confirmation (`CONFIRMED`).
2. Patients can cancel an active appointment up to **12 hours** before `scheduledStart`. Doctors can cancel with a **mandatory** `cancellationReason`.
3. Rejected doctors (`REJECTED`) can update their profile/documents and resubmit (`PENDING`), while preserving all previous `DoctorVerificationReview` history.
4. Initial specialization list: `General Physician`, `Dentistry`, `Dermatology`, `Cardiology`, `Orthopaedics`, `Paediatrics`, `Gynaecology`, `Ophthalmology`.
5. Only `ACTIVE`, admin-`APPROVED` doctors can appear in public search or accept appointments. Paid promotion must never affect `verificationStatus`.
6. Anyone may browse publicly approved doctor profiles; patients must authenticate before booking.
7. Admin accounts cannot be created through public registration.
8. Patients must not access another patient's private information; doctors must not access appointments belonging to other doctors.
9. Only authorized administrators can make verification decisions.

## 4. Rules Enforced in Backend Logic & Transactions (Not DB Constraints Alone)
- **Overlapping appointment prevention**: A standard SQL unique constraint cannot prevent arbitrary overlapping `[scheduledStart, scheduledEnd)` intervals. Booking endpoints must use `prisma.$transaction` to verify `doctor.verificationStatus === 'APPROVED'` and `user.accountStatus === 'ACTIVE'`, check `DoctorAvailability`, and query for overlapping `PENDING`/`CONFIRMED` appointments (`existing.scheduledStart < requestedEnd && existing.scheduledEnd > requestedStart`) before creating the row.
- **12-hour patient cancellation window**: Enforced in backend service logic by checking `scheduledStart.getTime() - Date.now() >= 12 * 60 * 60 * 1000` when `cancelledByRole === 'PATIENT'`.
- **Mandatory doctor cancellation reason**: Enforced via Zod/service validation requiring non-empty `cancellationReason` when `cancelledByRole === 'DOCTOR'`.
- **Resubmission state transition**: Only doctors in `REJECTED` status may transition back to `PENDING` (updating `lastSubmittedAt`); `APPROVED` or `SUSPENDED` doctors cannot self-reset status.
- **Role-based visibility & paid promotion separation**: Enforced in query filters (`verificationStatus: 'APPROVED'`, `user.accountStatus: 'ACTIVE'`) and strict input whitelisting.

## 5. Future Runtime Driver Adapter Requirement (Prisma 7)
Prisma 7 (`Query Compiler: enabled`) requires a driver adapter for direct MySQL connections at runtime:
- `@prisma/adapter-mariadb@~7.10.1`
- `mariadb@^3.5.5`
These will be proposed for installation when MySQL runtime integration begins.
