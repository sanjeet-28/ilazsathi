# ilajsathi.com — Authentication & Security Design

> **Status:** Implemented across Phases 4B–9 (`/api/v1/auth/*`, email verification, password reset, private document uploads, and transactional notification outbox). Antivirus scanning (`ClamAV`) remains a production hardening requirement.

---

## 1. Role Boundaries
- **`PATIENT`**: Can register publicly, manage own `PatientProfile`, search approved doctors, and book/cancel own appointments. Cannot access other patients' records or doctor/admin routes.
- **`DOCTOR`**: Can register publicly (starts as `PENDING`), manage own `DoctorProfile`, upload verification documents, set availability, and manage own appointments. Cannot self-approve or access other doctors' appointments.
- **`ADMIN`**: **Never** publicly registrable; provisioned only via secure CLI seed or existing admin. Can review doctor documents, approve/reject/suspend/reactivate doctors, and view `AdminActivityLog`.

## 2. Password Hashing & Email Normalization
- **Email normalization**: Trim whitespace and lowercase (`email.trim().toLowerCase()`) before validation, storage, and lookup. Uniqueness is enforced at the database level (`User.email @unique`).
- **Password hashing**: Hash passwords using **Argon2id** (`argon2@0.45.2`) with OWASP minimum parameters: `memoryCost: 19456` (19 MiB), `timeCost: 2`, `parallelism: 1`. Never store or log plaintext passwords.

## 3. Session, Access Token & Refresh Token Strategy
- **Access Token**: Short-lived `HS256` JWT (`15m` expiry) signed with `jose`, containing `sub` (`userId`), `sid` (`sessionId`), `role`, `iss`, and `aud`, sent via `Authorization: Bearer <token>` and kept in frontend memory (never `localStorage`).
- **Refresh Token**: Long-lived opaque random token (`crypto.randomBytes(48)`, `7d` expiry) stored in an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie (`ilajsathi_refresh_token`) scoped to `/api/v1/auth` with no `Domain` attribute.
- **Database Storage (`AuthSession`)**: Only a `SHA-256` hash of the refresh token is stored in `AuthSession.refreshTokenHash`.
- **Atomic Rotation & Reuse Detection**: Each `/auth/refresh` call atomically claims the active session (`updateMany` where `revokedAt: null`) inside `prisma.$transaction`, issues a new `AuthSession`, and rotates the cookie. Presenting a previously revoked refresh token revokes all active sessions for that user.
- **CSRF / Origin Protection**: Cookie-authenticated routes (`/refresh`, `/logout`) enforce exact-origin checks against `FRONTEND_URL` alongside `SameSite=Lax` and strict CORS (`credentials: true`).
- **Logout**: Marks the current `AuthSession.revokedAt = now()` and clears the refresh cookie.

## 4. Rate Limiting & Account Protection
- Apply `express-rate-limit` to `/api/v1/auth/login`, `/api/v1/auth/register/*`, and `/api/v1/auth/refresh`.
- Return generic `"Invalid email or password"` responses on login failure to prevent account enumeration.
- Reject login and token refresh for users with `accountStatus === 'SUSPENDED'`.

## 5. Authorization & Ownership Enforcement
- **Role Guard**: `authorizeRoles(...allowedRoles)` middleware checks `req.user.role` after `authenticate`.
- **Preventing Role Escalation**: Registration and profile update schemas (`zod`) must strictly whitelist allowed fields and reject/ignore `role`, `accountStatus`, `verificationStatus`, and `verifiedAt`.
- **Resource Ownership**: Every patient/doctor endpoint scopes Prisma queries by `req.user.id` (e.g., `where: { id, patientId: currentPatient.id }`), returning `403` or `404` on mismatch.
- **Verification Gate**: Public doctor search and appointment booking enforce `verificationStatus === 'APPROVED'` and `user.accountStatus === 'ACTIVE'`.

## 6. Private Verification Documents & Sensitive Data Handling
- **Storage**: Store uploaded files in a private directory outside any static/public web root (`backend/uploads/verification-docs/`).
- **Validation**: Verify magic-byte file signature using `file-type` (`application/pdf`, `image/jpeg`, `image/png` only), max size `10 MB`, 1 file per request, sanitize original filenames, and assign UUID `storageKey` filenames. Delete temporary files if validation or DB writes fail.
- **Access**: Never expose `storageKey` or filesystem paths in public APIs. Stream downloads only through authenticated endpoints with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`, restricted to the owning `DOCTOR` or an `ADMIN`.
- **Production Note (Antivirus)**: Automated malware/antivirus scanning (e.g., ClamAV) on uploaded documents is an additional production requirement and is not implemented in Phase 6.
- **Data Minimization**: Never return `passwordHash`, `refreshTokenHash`, or internal admin notes in public responses.

## 7. Future Dependencies Required (Not Installed Yet)
When implementing authentication and document upload in a future phase, the following packages will be proposed for approval:
- `bcryptjs` (`^3.0.x`) + `@types/bcryptjs` (or `argon2`) — password hashing.
- `jsonwebtoken` (`^9.0.x`) + `@types/jsonwebtoken` — JWT signing/verification.
- `cookie-parser` (`^1.4.x`) + `@types/cookie-parser` — reading HttpOnly refresh cookies.
- `express-rate-limit` (`^7.x`) — brute-force protection on auth endpoints.
- `multer` (`^2.x` or `^1.4.5-lts.2`) + `@types/multer` — multipart verification document upload.
