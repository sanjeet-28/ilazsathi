# ilajsathi.com — Authentication & Security Design

> **Status:** Design specification for upcoming authentication phases. No auth packages or endpoints are implemented in Phase 2.

---

## 1. Role Boundaries
- **`PATIENT`**: Can register publicly, manage own `PatientProfile`, search approved doctors, and book/cancel own appointments. Cannot access other patients' records or doctor/admin routes.
- **`DOCTOR`**: Can register publicly (starts as `PENDING`), manage own `DoctorProfile`, upload verification documents, set availability, and manage own appointments. Cannot self-approve or access other doctors' appointments.
- **`ADMIN`**: **Never** publicly registrable; provisioned only via secure CLI seed or existing admin. Can review doctor documents, approve/reject/suspend/reactivate doctors, and view `AdminActivityLog`.

## 2. Password Hashing & Email Normalization
- **Email normalization**: Trim whitespace and lowercase (`email.trim().toLowerCase()`) before validation, storage, and lookup. Uniqueness is enforced at the database level (`User.email @unique`).
- **Password hashing**: Hash passwords using `argon2` (Argon2id) or `bcryptjs` (cost factor `>= 12`). Never store or log plaintext passwords.

## 3. Session, Access Token & Refresh Token Strategy
- **Access Token**: Short-lived signed JWT (`15m` expiry) containing `{ sub: userId, role }`, sent via `Authorization: Bearer <token>`.
- **Refresh Token**: Long-lived opaque random token (`7d` expiry) stored in an `HttpOnly`, `SameSite=Lax` (or `Strict`), `Secure` (in production) cookie.
- **Database Storage (`AuthSession`)**: Only a cryptographic hash (`SHA-256` or `HMAC-SHA256`) of the refresh token is stored in `AuthSession.refreshTokenHash`.
- **Rotation & Reuse Detection**: Each `/auth/refresh` call revokes the old session (`revokedAt = now()`) and issues a new `AuthSession`. Presenting a previously revoked refresh token triggers revocation of all active sessions for that user.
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
- **Storage**: Store uploaded files in a private directory outside any static/public web root (e.g., `backend/uploads/verification-docs/`).
- **Validation**: Verify file extension, magic-byte MIME type (PDF, JPG, PNG only), and max file size; assign UUID `storageKey` filenames.
- **Access**: Never expose `storageKey` or filesystem paths in public APIs. Stream documents only through authenticated endpoints restricted to the owning `DOCTOR` or an `ADMIN`.
- **Data Minimization**: Never return `passwordHash`, `refreshTokenHash`, or internal admin notes in public responses.

## 7. Future Dependencies Required (Not Installed Yet)
When implementing authentication and document upload in a future phase, the following packages will be proposed for approval:
- `bcryptjs` (`^3.0.x`) + `@types/bcryptjs` (or `argon2`) — password hashing.
- `jsonwebtoken` (`^9.0.x`) + `@types/jsonwebtoken` — JWT signing/verification.
- `cookie-parser` (`^1.4.x`) + `@types/cookie-parser` — reading HttpOnly refresh cookies.
- `express-rate-limit` (`^7.x`) — brute-force protection on auth endpoints.
- `multer` (`^2.x` or `^1.4.5-lts.2`) + `@types/multer` — multipart verification document upload.
