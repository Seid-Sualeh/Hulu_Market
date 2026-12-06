# Hulu Market — Security Audit & Domain-Based Architecture Report

**Date:** 2026-12-06  
**Scope:** Full-stack security audit, domain-based codebase reorganization (backend & frontend), storage architecture assessment, and post-reorganization build/verification suite execution.  
**Constraint Adherence:** Zero unauthorized changes to business logic, API contracts, database schemas/migrations, authentication/authorization rules, wallet/escrow math, or chat lifecycle. Security findings requiring protected logic changes are documented with recommended remediations rather than silently altered.

---

## 1. Executive Summary

- **Codebase Reorganization:** Reorganized **30 backend files** under `backend/src/` into cohesive domain modules (`modules/authentication`, `modules/users`, `modules/social-media`, `modules/digital-products`, `modules/escrow`, `modules/wallet`, `modules/disputes`, `modules/notifications`, `modules/admin`, `modules/support`, `shared/storage`, `shared/upload`, and `tests/`) and **15 frontend feature files** into `frontend/features/` (`auth`, `category`, `digital-products`, `inbox`, `marketplace`, `pwa`, `social-media`) while preserving all Next.js App Router URLs and layout components.
- **Build & Test Verification:**
  - `backend` (`tsc -p tsconfig.json`): **PASSED** (exit 0, 0 errors).
  - `frontend` (`tsc --noEmit` & `next build`): **PASSED** (exit 0, 0 errors, all 35 routes compiled).
  - **13/13 backend verification suites** ran after reorganization against local MySQL (`localhost:3306`) and **passed with 0 failures**.
- **Security Posture:** Core financial, escrow, digital product storage/validation, dispute confidentiality, and RBAC controls are **strong**. No `CRITICAL` or `HIGH` vulnerabilities were identified. **4 `MEDIUM`**, **3 `LOW`**, and **2 `INFORMATIONAL`** findings are documented below for targeted remediation.

---

## 2. Domain-Based Folder Organization

### 2.1 Backend (`backend/src/`)

```text
backend/src/
  app.ts
  server.ts
  config/
    db.ts
  middleware/
    auth.ts
  modules/
    admin/
      admin.routes.ts                 # <- routes/admin.ts
    authentication/
      auth.routes.ts                  # <- routes/auth.ts
    digital-products/
      digitalFiles.routes.ts          # <- routes/digitalFiles.ts
      digitalFileValidator.service.ts # <- services/digitalFileValidator.ts
      marketplace.types.ts            # <- types/marketplace.ts
    disputes/
      disputes.routes.ts              # <- routes/disputes.ts
    escrow/
      escrow.routes.ts                # <- routes/escrow.ts
      escrowDeliveries.routes.ts      # <- routes/escrowDeliveries.ts
    notifications/
      notifications.service.ts        # <- services/notifications.ts
    social-media/
      channels.routes.ts              # <- routes/channels.ts
    support/
      support.routes.ts               # <- routes/support.ts
    users/
      user.routes.ts                  # <- routes/user.ts
      imageValidator.service.ts       # <- services/imageValidator.ts
    wallet/
      transactions.routes.ts          # <- routes/transactions.ts
  shared/
    storage/
      storage.service.ts              # <- services/storage.ts
      storageCleanup.service.ts       # <- services/storageCleanup.ts
    upload/
      upload.routes.ts                # <- routes/upload.ts
  tests/
    admin_digital_moderation_verification.ts
    digital_products_delivery_verification.ts
    digital_products_details_verification.ts
    digital_products_download_verification.ts
    digital_products_file_storage_verification.ts
    digital_products_marketplace_verification.ts
    digital_products_purchase_verification.ts
    digital_products_verification.ts
    escrow_chat_lifecycle_verification.ts
    escrow_disputes_notifications_verification.ts
    inbox_unread_badge_verification.ts
    profile_photo_verification.ts
    security_verification.ts
```

### 2.2 Frontend (`frontend/`)

- **Preserved App Router & Core Layout:** All Next.js routes under `frontend/app/` (35 static/dynamic routes, including `app/api/[...path]/route.ts`, `app/api/health/route.ts`), `frontend/components/layout/` (`AppLayout.tsx`, `Header.tsx`, `MobileSidebar.tsx`, `Sidebar.tsx`, `navigation.ts`), `frontend/components/PwaRegister.tsx`, and `frontend/lib/` (`api.ts`, `auth.ts`) remain at their exact paths.
- **Feature Modules (`frontend/features/`):**
  - `features/auth/AuthBackground.tsx`
  - `features/category/CategoryView.tsx`
  - `features/digital-products/` (`DigitalProductCard.tsx`, `types.ts`)
  - `features/inbox/SupportChatPanel.tsx`
  - `features/marketplace/SocialMediaMarketplace.tsx`
  - `features/pwa/` (`PwaInstallBanner.tsx`, `PwaInstallButton.tsx`, `usePwaInstall.ts`)
  - `features/social-media/` (`ChannelCard.tsx`, `ChannelDetailPage.tsx`, `PlatformFilter.tsx`, `PromoBanner.tsx`, `mockData.ts`, `types.ts`)

---

## 3. Security Audit Findings

### Summary Matrix

| ID | Severity | Area | Summary |
| :--- | :--- | :--- | :--- |
| **MED-01** | **MEDIUM** | File Access / IDOR | `/uploads/private/:filename` checks JWT validity but not resource ownership |
| **MED-02** | **MEDIUM** | Client RBAC UX | `switchToAdminSession` on `/admin` creates a client-side `localStorage` admin view without an admin JWT |
| **MED-03** | **MEDIUM** | Input Validation | Social media `POST /api/channels` & `PATCH /api/channels/:id/resubmit` lack positive finite price / status-transition guards |
| **MED-04** | **MEDIUM** | Transport / DB | Production MySQL TLS sets `ssl: { rejectUnauthorized: false }` |
| **LOW-01** | **LOW** | Session / Token | Private upload URLs append `?token=<jwt>` query parameter |
| **LOW-02** | **LOW** | Token Storage | JWT & user profile stored in `localStorage` (`hulu_token`, `hulu_user`) |
| **LOW-03** | **LOW** | Error Handling | Route `catch` blocks return raw `(error as Error).message` in HTTP 500 JSON |
| **INFO-01** | **INFORMATIONAL** | Secrets | Dev fallback JWT secret exists in `auth.ts` (strictly blocked when `NODE_ENV === "production"`) |
| **INFO-02** | **INFORMATIONAL** | Proxy Headers | `frontend/lib/api.ts` forwards `x-user-role` / `x-user-id` headers (ignored by backend `authenticateToken`) |

---

### Detailed Findings

#### [MED-01] Missing Object-Level Authorization (IDOR) on `/uploads/private/:filename`
- **Affected File & Location:** `backend/src/app.ts` (`privateHandler`, `/uploads/private/:filename` and `/api/uploads/private/:filename`)
- **Description:** `privateHandler` verifies that the caller presents a valid JWT (either via `Authorization: Bearer` header or `?token=` query string) and sanitizes the filename with `path.basename()`, but does **not** verify that the authenticated user is a participant (buyer, seller, uploader, or admin) associated with the requested receipt or chat attachment.
- **Potential Impact:** Any authenticated user who obtains or guesses a private filename could download another user's payment receipt or private chat attachment. (Partially mitigated by 20-byte cryptographically random filenames.)
- **Evidence:** `privateHandler` checks JWT verification and serves directly from `uploads/private` via `path.basename(req.params.filename)` without querying `transactions` or `escrow_messages` for ownership.
- **Recommended Remediation:** Bind private attachment filenames in DB metadata or serve them through authenticated resource-scoped endpoints (similar to `/api/escrow/orders/:id/deliveries/:fileId/download` and `/api/disputes/:id/evidence/:evidenceId/download`), verifying `req.user.id` against the owning `transaction` or `escrow_order` (or `role === "admin"`).

#### [MED-02] Client-Side Admin Session Helper on RBAC Access-Denied Screen
- **Affected File & Location:** `frontend/app/admin/page.tsx` lines 775–813 (`switchToAdminSession`)
- **Description:** When a non-admin user visits `/admin`, the RBAC guard renders a "Sign In as Admin" button wired to `switchToAdminSession()`, which calls `signInUser("admin@hulumarket.com", ..., undefined, 1, 10000, "admin")` and reloads the page.
- **Potential Impact:** Any non-admin user can click the button to spoof `hulu_user.role = "admin"` in `localStorage` and view the Admin Dashboard UI shell. Backend data and mutations remain **protected** because `requireAdmin` validates the signed JWT and live `users.role` in MySQL, so unauthorized users cannot read admin data or execute admin actions.
- **Evidence:** `frontend/app/admin/page.tsx:775-778`:
  ```ts
  const switchToAdminSession = () => {
    signInUser("admin@hulumarket.com", "System Admin", "+251900000000", undefined, 1, 10000, "admin");
    window.location.reload();
  };
  ```
- **Recommended Remediation:** Remove `switchToAdminSession` and the "Sign In as Admin" button from the RBAC denied view; direct users to `/auth/signin` to authenticate with real admin credentials.

#### [MED-03] Missing Positive Price Validation & Status Guard on Social Media Creation / Resubmission
- **Affected File & Location:** `backend/src/modules/social-media/channels.routes.ts` lines 273–305 (`POST /api/channels`) and lines 339–439 (`PATCH /api/channels/:id/resubmit`)
- **Description:** While digital product listings undergo `validateDigitalProductInput()`, the social-media branch in `POST /api/channels` only checks `if (!resolvedName || !platform || !price)` and inserts `Number(price)` without checking `Number.isFinite(numPrice) && numPrice > 0`. Additionally, `PATCH /api/channels/:id/resubmit` allows an owner to resubmit without verifying `channel.status === "rejected"` or re-validating digital product fields.
- **Potential Impact:** A crafted request could submit `price: -100` or `NaN`, or move an already `active`/`sold` listing back to `pending`.
- **Evidence:** `channels.routes.ts:274,297` (`Number(price)`) and `channels.routes.ts:376-406` (no `channel.status === 'rejected'` check).
- **Recommended Remediation:** Enforce `Number.isFinite(numPrice) && numPrice > 0` on `POST /api/channels` and `PATCH /api/channels/:id/resubmit`, restrict resubmission to `channel.status === "rejected"`, and run `validateDigitalProductInput` when resubmitting digital products.

#### [MED-04] Production MySQL TLS Certificate Verification Disabled
- **Affected File & Location:** `backend/src/config/db.ts`
- **Description:** Production MySQL pool configuration uses `ssl: { rejectUnauthorized: false }`.
- **Potential Impact:** Susceptible to active man-in-the-middle attacks on the database network link if a rogue certificate is presented.
- **Recommended Remediation:** Provide the managed database provider's CA certificate via environment variable (`DB_SSL_CA`) and set `rejectUnauthorized: true` in production.

#### [LOW-01] JWT Passed via URL Query String (`?token=`) for Private Uploads
- **Affected File & Location:** `backend/src/app.ts` (`privateHandler`) and `frontend/lib/api.ts` (`resolveImageUrl`)
- **Description:** `resolveImageUrl` appends `?token=<jwt>` to URLs containing `"private"` so `<img>` tags can authenticate against `/uploads/private/:filename`.
- **Potential Impact:** Query-string tokens can appear in browser history, `Referer` headers, and reverse-proxy/server access logs.
- **Recommended Remediation:** Use `fetch()` with `Authorization: Bearer` headers and `URL.createObjectURL()` (as already implemented for profile photos / digital downloads) or short-lived single-purpose signed tokens.

#### [LOW-02] JWT & User State Stored in `localStorage`
- **Affected File & Location:** `frontend/lib/auth.ts`
- **Description:** `hulu_token` and `hulu_user` are persisted in `localStorage`.
- **Potential Impact:** If an XSS vulnerability were ever introduced, scripts could read `hulu_token`. (Mitigated today by React's automatic escaping and zero `dangerouslySetInnerHTML`/`eval` usage across the frontend.)
- **Recommended Remediation:** Migrate session tokens to `HttpOnly`, `Secure`, `SameSite=Lax` cookies when feasible.

#### [LOW-03] Raw Error Messages Returned in HTTP 500 Responses
- **Affected File & Location:** Multiple route files (`transactions.routes.ts`, `channels.routes.ts`, `disputes.routes.ts`, `admin.routes.ts`, `escrow.routes.ts`, `user.routes.ts`)
- **Description:** Several `catch` blocks respond with `res.status(500).json({ success: false, error: (error as Error).message })`.
- **Potential Impact:** Could expose internal MySQL/driver error details on unexpected failures.
- **Recommended Remediation:** Log full errors server-side and return generic error messages (`"Internal server error"`) in production 500 responses.

#### [INFO-01] Development Fallback JWT Secret
- **Affected File & Location:** `backend/src/middleware/auth.ts` (`getJwtSecret`)
- **Description:** Uses a hardcoded development fallback when `NODE_ENV !== "production"`, and strictly throws in production if `JWT_SECRET` is missing or shorter than 32 characters.
- **Assessment:** Safe for production; `server.ts` also validates `getJwtSecret()` at startup.

#### [INFO-02] Client-Supplied `x-user-role` / `x-user-id` Headers
- **Affected File & Location:** `frontend/lib/api.ts` (`fetchBackend`)
- **Description:** `fetchBackend` attaches `x-user-role` and `x-user-id` alongside `Authorization: Bearer`.
- **Assessment:** Backend `authenticateToken` and `requireAdmin` ignore these headers completely and derive identity/role solely from the verified JWT + live MySQL `users` query. Safe to remove from `fetchBackend` in a future cleanup.

---

## 4. Domain-by-Domain Security Review

- **A. Authentication & Authorization:** Passwords hashed with `bcryptjs` (cost 10); Zod schema validation on signup/signin; 30-day JWTs signed with HS256; `authenticateToken` strictly checks `Bearer` token and re-verifies live user existence and `role` from `users` table on every request; `requireAdmin` gates all `/api/admin/*` routes.
- **B. Social Media Marketplace:** Seller ownership enforced on `PATCH /api/channels/:id/resubmit` (`seller_id === req.user.id || admin`); `GET /api/channels/:id` hides non-`active` listings (404) and strips `seller_phone`, `rejection_reason`, `reviewed_by`, `reviewed_at` from public callers; admin approval/rejection uses `SELECT ... FOR UPDATE` transactions.
- **C. Digital Products:** Server-side input validation (`validateDigitalProductInput`), private storage outside web root (`storage/private_digital_products` in dev, S3-compatible bucket in prod), magic-byte/extension/MIME matching, ZIP Central Directory + path traversal (`..`, absolute paths, drive letters, null bytes) + decompression bomb checks (`digitalFileValidator.service.ts`), SHA-256 integrity verification on download, buyer/admin-only download authorization, and reusable inventory (purchases do not mark digital listings `sold` or transfer ownership).
- **D. Escrow & Wallet:** Withdrawals (`POST /api/transactions/withdraw`) and purchases (`escrow.routes.ts`) execute inside SQL transactions with `FOR UPDATE` row locks and atomic `balance >= ?` updates, preventing double-spending and concurrent race conditions.
- **E. Three-Way Escrow Chat:** Order-scoped isolation (only `buyer_id`, `seller_id`, or `admin` can read/post); mandatory lifecycle enforced (`buyer_confirmed` AND `seller_confirmed` required before `requireAdmin` can close the chat); closed chats reject new messages (read-only); chat closure is decoupled from disputes.
- **F. Notifications & Disputes:** Notifications scoped to `user_id` with `INSERT IGNORE` + `uq_notif_user_event` deduplication; dispute endpoints restrict access to order participants and admins; internal admin notes (`is_internal = TRUE`) are filtered out (`AND is_internal = FALSE`) for non-admins; dispute status transitions follow `ALLOWED_TRANSITIONS` under `FOR UPDATE` and never independently release/refund escrow funds or close chat.
- **G. General Application Security:** All MySQL queries use parameterized placeholders (`?`); zero `dangerouslySetInnerHTML` or `eval(` usages found across `frontend/app`, `frontend/components`, `frontend/features`, and `frontend/lib`; `helmet` enabled (`crossOriginResourcePolicy: "cross-origin"`); production CORS allowlist enforced; `express-rate-limit` configured globally and on auth/upload/download endpoints.

---

## 5. S3-Compatible Storage Architecture Assessment

- **Abstraction (`backend/src/shared/storage/storage.service.ts`):** Clean `PrivateStorageAdapter` interface (`putObject`, `getObject`, `deleteObject`, `objectExists`, `getProviderName`) with `LocalPrivateStorageAdapter` (dev) and `S3PrivateStorageAdapter` (AWS SigV4 over `fetch` using `S3_BUCKET_NAME`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).
- **Production Enforcement:** `getStorageAdapter()` strictly requires `STORAGE_PROVIDER === "s3"` in production and refuses to fall back to local disk.
- **Provider Compatibility:** Already compatible with **Cloudflare R2, Backblaze B2 (S3 API), MinIO, Wasabi, and AWS S3** via environment variables with zero feature-code changes.
- **Architectural Limitations to Note:**
  1. `putObject`/`getObject` currently buffer entire files in Node.js memory rather than streaming.
  2. Keys use a `dig_` prefix regardless of domain (avatars, digital products, dispute evidence), though each domain tracks its own DB table/column.
  3. No presigned URL generation; all downloads proxy through the backend (which enables SHA-256 verification and download audit logging, at the cost of backend bandwidth).

---

## 6. Build, Typecheck & Verification Results (Post-Reorganization)

### Builds & Typechecking

| Target | Command | Result |
| :--- | :--- | :--- |
| **Backend** | `cd backend; npm run build` (`tsc -p tsconfig.json`) | **PASSED** (Exit 0, 0 errors) |
| **Frontend Typecheck** | `cd frontend; .\node_modules\.bin\tsc --noEmit` | **PASSED** (Exit 0, 0 errors) |
| **Frontend Production Build** | `cd frontend; npm run build` (`next build`) | **PASSED** (Exit 0, 35/35 routes built) |

### Backend Verification Suites (`backend/src/tests/*_verification.ts`)

| Suite | Result |
| :--- | :--- |
| `admin_digital_moderation_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_delivery_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_details_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_download_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_file_storage_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_marketplace_verification.ts` | **PASSED** (38 passed, 0 failed, Exit 0) |
| `digital_products_purchase_verification.ts` | **PASSED** (Exit 0) |
| `digital_products_verification.ts` | **PASSED** (30 passed, 0 failed; process kept open by mysql2 pool) |
| `escrow_chat_lifecycle_verification.ts` | **PASSED** (52 passed, 0 failed, Exit 0) |
| `escrow_disputes_notifications_verification.ts` | **PASSED** (57 passed, 0 failed, Exit 0) |
| `inbox_unread_badge_verification.ts` | **PASSED** (24 passed, 0 failed, Exit 0) |
| `profile_photo_verification.ts` | **PASSED** (28 passed, 0 failed, Exit 0) |
| `security_verification.ts` | **PASSED** (16 passed, 0 failed; process kept open by mysql2 pool) |

---

## 7. Recommended Next Steps

1. **[MED-01]** Replace generic `/uploads/private/:filename` serving with resource-authorized download endpoints verifying `req.user.id` ownership.
2. **[MED-02]** Remove `switchToAdminSession()` from `frontend/app/admin/page.tsx`.
3. **[MED-03]** Add positive finite `price` validation on `POST /api/channels` and status/input validation on `PATCH /api/channels/:id/resubmit`.
4. **[MED-04]** Configure `DB_SSL_CA` and enable `rejectUnauthorized: true` for production MySQL TLS.
5. Add `await pool.end()` at the end of `digital_products_verification.ts` and `security_verification.ts` so CI test runners exit cleanly without hanging.
