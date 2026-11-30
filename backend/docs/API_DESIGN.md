# ilajsathi.com — Proposed REST API Design (`/api/v1`)

> **Status:** Core MVP endpoints implemented (`/api/v1/health`, `/api/v1/auth/*`, `/api/v1/specializations`, `/api/v1/doctors/*`, `/api/v1/appointments/*`, `/api/v1/admin/*`).

### Email Verification & Password Recovery (`/api/v1/auth`)
- `POST /api/v1/auth/verify-email/request` & `/resend` — generic response, 24h SHA-256 token in `AuthToken`.
- `POST /api/v1/auth/verify-email/confirm` — consumes one-time token and sets `User.emailVerifiedAt`.
- `POST /api/v1/auth/password/forgot` — generic response, 30m SHA-256 token in `AuthToken`.
- `POST /api/v1/auth/password/reset` — Argon2id hash update, consumes token, and revokes all active `AuthSession` records.

---

## 1. Authentication (`/api/v1/auth`)

| Method | Endpoint | Access | Purpose | Request / Params | Response (Success) | Validation & Auth Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register/patient` | Public | Register a new patient account | Body: `email`, `password`, `fullName`, `phone` | `201`: `{ user, accessToken }` + HttpOnly refresh cookie | Normalize email lowercase; enforce strong password; role fixed to `PATIENT` |
| `POST` | `/api/v1/auth/register/doctor` | Public | Register a new doctor account | Body: `email`, `password`, `fullName`, `qualification`, `registrationNumber`, `registrationCouncil`, `experienceYears`, `city`, `area`, `pinCode`, `specializationIds[]` | `201`: `{ user, doctorProfile, accessToken }` | Role fixed to `DOCTOR`; `verificationStatus` forced to `PENDING` |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user | Body: `email`, `password` | `200`: `{ user, accessToken }` + HttpOnly refresh cookie | Rate-limited; generic error on invalid credentials; blocks `SUSPENDED` accounts |
| `POST` | `/api/v1/auth/refresh` | Cookie | Rotate refresh token & issue new access token | Cookie: `refreshToken` | `200`: `{ accessToken }` + rotated refresh cookie | Verifies hashed token in `AuthSession`, checks `expiresAt` & `revokedAt === null` |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revoke current session | Cookie: `refreshToken` | `200`: `{ success: true }` | Marks `AuthSession.revokedAt = now()` and clears cookie |
| `GET` | `/api/v1/auth/me` | Authenticated | Get current authenticated user profile | Bearer JWT | `200`: `{ user, profile }` | Excludes `passwordHash` |

---

## 2. Public Doctor Discovery (`/api/v1/doctors`)

| Method | Endpoint | Access | Purpose | Request / Params | Response (Success) | Validation & Auth Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/doctors` | Public | Search approved doctors | Query: `q` (name), `specialization`, `city`, `area`, `pinCode` (6 digits), `page`, `limit` | `200`: `{ items[], pagination }` | **Mandatory filter:** `verificationStatus = APPROVED` and `user.accountStatus = ACTIVE` |
| `GET` | `/api/v1/doctors/:doctorId` | Public | View single approved doctor profile | Param: `doctorId` (UUID) | `200`: `{ doctor, specializations[], availability[] }` | Returns `404` if doctor is not `APPROVED` or user is `SUSPENDED`; never exposes document `storageKey` |
| `GET` | `/api/v1/specializations` | Public | List active specializations | Optional `activeOnly=true` | `200`: `{ specializations[] }` | Read-only catalog |

---

## 3. Patient Module (`/api/v1/patients`)

| Method | Endpoint | Access | Purpose | Request / Params | Response (Success) | Validation & Auth Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/patients/me` | `PATIENT` | Get own patient profile | Bearer JWT | `200`: `{ profile }` | Ownership enforced via `req.user.id` |
| `PATCH` | `/api/v1/patients/me` | `PATIENT` | Update own patient profile | Body: `fullName`, `phone` | `200`: `{ profile }` | Cannot modify `role` or `accountStatus` |
| `POST` | `/api/v1/appointments` | `PATIENT` | Request appointment with approved doctor | Body: `doctorId`, `scheduledStart` (UTC ISO), `patientNote?` | `201`: `{ appointment }` | Transactional check: doctor must be `APPROVED` & `ACTIVE`; slot must match `DoctorAvailability` and not overlap `PENDING`/`CONFIRMED` appointments |
| `GET` | `/api/v1/patients/me/appointments` | `PATIENT` | List patient's own appointments | Query: `status?`, `page`, `limit` | `200`: `{ items[], pagination }` | Scoped strictly to `patientId` of `req.user` |
| `PATCH` | `/api/v1/patients/me/appointments/:id/cancel` | `PATIENT` | Cancel own appointment | Param: `id`, Body: `cancellationReason?` | `200`: `{ appointment }` | Ownership check; only `PENDING`/`CONFIRMED` appointments; **enforces 12-hour cutoff** (`scheduledStart - now >= 12h`); sets `cancelledByRole = PATIENT`, `cancelledAt` |

---

## 4. Doctor Module (`/api/v1/doctors/me`)

| Method | Endpoint | Access | Purpose | Request / Params | Response (Success) | Validation & Auth Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/doctors/me` | `DOCTOR` | Get own profile & verification status | Bearer JWT | `200`: `{ profile, verificationStatus, reviews[] }` | Ownership enforced via `req.user.id` |
| `PATCH` | `/api/v1/doctors/me` | `DOCTOR` | Update profile details | Body: `bio`, `consultationFee`, `consultationDurationMin`, `city`, `area`, `pinCode`, `specializationIds[]` | `200`: `{ profile }` | Cannot self-modify `verificationStatus` or `verifiedAt` |
| `POST` | `/api/v1/doctors/me/documents` | `DOCTOR` | Upload verification document | Multipart file + `documentType` | `201`: `{ document }` | Private storage outside public root; strict MIME/size validation |
| `GET` | `/api/v1/doctors/me/documents` | `DOCTOR` | List own uploaded documents | Bearer JWT | `200`: `{ documents[] }` | Metadata only; download via authorized stream endpoint |
| `POST` | `/api/v1/doctors/me/resubmit` | `DOCTOR` | Resubmit profile & documents after rejection | Bearer JWT | `200`: `{ profile }` | Allowed only when `verificationStatus === REJECTED`; resets to `PENDING`, updates `lastSubmittedAt`, preserves all `DoctorVerificationReview` history |
| `PUT` | `/api/v1/doctors/me/availability` | `DOCTOR` | Replace/update weekly availability windows | Body: `windows[]` (`dayOfWeek`, `startTime`, `endTime`, `slotDurationMin`, `isActive`) | `200`: `{ availabilities[] }` | Validate `startTime < endTime` and no invalid overlaps |
| `GET` | `/api/v1/doctors/me/appointments` | `DOCTOR` | View own appointment requests | Query: `status?`, `date?` | `200`: `{ items[] }` | Scoped strictly to `doctorId` of `req.user` |
| `PATCH` | `/api/v1/doctors/me/appointments/:id/status` | `DOCTOR` | Confirm, reject, cancel, or complete appointment | Body: `status` (`CONFIRMED`, `REJECTED`, `CANCELLED`, `COMPLETED`), `cancellationReason?` | `200`: `{ appointment }` | Ownership check + valid state transition; `CANCELLED` requires **mandatory** `cancellationReason` and sets `cancelledByRole = DOCTOR`, `cancelledAt` |

---

## 5. Admin Module (`/api/v1/admin`)

| Method | Endpoint | Access | Purpose | Request / Params | Response (Success) | Validation & Auth Rules |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/dashboard` | `ADMIN` | Summary counts (pending, approved, suspended, appointments) | Bearer JWT | `200`: `{ metrics }` | `ADMIN` role only |
| `GET` | `/api/v1/admin/verifications/pending` | `ADMIN` | List doctors awaiting verification | Query: `status?`, `page`, `limit` | `200`: `{ items[], pagination }` | `ADMIN` role only |
| `GET` | `/api/v1/admin/doctors/:doctorId/documents/:docId/download` | `ADMIN` | Stream private verification document | Params: `doctorId`, `docId` | `200`: File stream (`Content-Disposition: inline/attachment`) | Authorized stream only; never public URL |
| `POST` | `/api/v1/admin/doctors/:doctorId/verify` | `ADMIN` | Approve or reject a doctor | Body: `decision` (`APPROVED` \| `REJECTED`), `notes?` | `200`: `{ doctorProfile, review }` | Transactionally updates `DoctorProfile.verificationStatus`, inserts `DoctorVerificationReview`, and writes `AdminActivityLog` |
| `PATCH` | `/api/v1/admin/doctors/:doctorId/status` | `ADMIN` | Suspend or reactivate a doctor | Body: `action` (`SUSPEND` \| `REACTIVATE`), `notes` | `200`: `{ doctorProfile }` | Updates status + writes `DoctorVerificationReview` & `AdminActivityLog` |
| `GET` | `/api/v1/admin/activity-logs` | `ADMIN` | View admin audit trail | Query: `page`, `limit`, `action?` | `200`: `{ logs[], pagination }` | Read-only audit log |
