# Hulu Market Academy — Complete Technical & Workflow README

> **Status:** Phases 1–10A implemented and verified in the local test environment.
> **Production Purchasing Gate:** **DISABLED by default** in `NODE_ENV=production` (`503 Service Unavailable`) unless `ACADEMY_PURCHASING_ENABLED="true"` is explicitly set.

---

## 1. Academy Overview

**Hulu Market Academy** (served under `/educational-videos` on the frontend and `/api/academy` on the backend) is the structured educational course marketplace integrated directly into **Hulu Market**.

### Purpose in Hulu Market
- Allows vetted instructors to author, organize, and submit multi-phase courses containing **YouTube-hosted video lessons** and **privately stored downloadable documents** (`PDF`, `DOC`, `DOCX`).
- Reuses Hulu Market's existing **users, JWT authentication, wallet, escrow orders, disputes, notifications, and private storage** — there is **no separate wallet, escrow, or payment processor**.

### Main User Roles
| Role | Authorization Mechanism | Responsibilities |
|---|---|---|
| **Student / Buyer** | `authenticateToken` (verified Bearer JWT) | Browse public courses, purchase approved courses through escrow, access entitled videos/resources, track progress (90% rule), confirm delivery, open disputes if needed |
| **Instructor** | `authenticateToken` + `requireApprovedInstructor` (active `instructor_profiles.status = 'approved'`) | Create/edit own draft courses, manage phases/topics/videos/resources, submit for moderation, submit updates to approved courses, withdraw own published courses, view own course & distinct active-student counts |
| **Administrator** | `requireAdmin` (`users.role = 'admin'`) | Approve/reject instructor applications, suspend instructors, moderate course versions, inspect instructors/entitlements/outbox, run read-only access investigations, close escrow trades & execute refunds |

### Technology Stack
- **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS)
- **Backend:** Node.js, Express, TypeScript
- **Database:** MySQL (InnoDB, `utf8mb4_unicode_ci`)
- **Video Hosting:** YouTube (IFrame Player API) — no video files are stored on Hulu Market servers
- **Document Storage:** Existing `PrivateStorageAdapter` (S3-compatible object storage in production; isolated local disk in development)

### Backend Module Map (`backend/src/modules/academy/`)
| File | Responsibility |
|---|---|
| `academy.types.ts` | Shared types, 13 expertise categories, artwork variants, phase icon keys |
| `academy.service.ts` | Phase 1 instructor applications, approval/rejection, suspension, audit log queries |
| `academyCourses.service.ts` | Phase 2 draft course CRUD, phases, topics, YouTube videos, private learning resources |
| `academyResourceValidator.service.ts` | YouTube URL validation & PDF/DOC/DOCX signature/structural validation (rejects ZIP) |
| `academyModeration.service.ts` | Phase 3 submission, immutable versions, admin moderation, withdrawal, public catalogue |
| `academyAdmin.service.ts` | Phase 4 admin instructor management, reports, `investigateCourseAccess` (hardened in 10A) |
| `academyPurchase.service.ts` | Phase 5 escrow-integrated course purchasing, idempotency, `ACADEMY_PURCHASING_ENABLED` gate |
| `academyEntitlement.service.ts` | Phase 6 authoritative entitlements, transactional outbox, 7-step private resource streaming |
| `academyDashboard.service.ts` | Phase 7 buyer, instructor, and admin dashboard aggregations |
| `academyProgress.service.ts` | Phase 8 persistent playback progress, unique interval union, 90% completion rule |
| `academy.routes.ts` | Express router mounting all `/api/academy/*` routes and route-specific rate limiters |

---

## 2. Complete User Journey

```mermaid
flowchart TD
    A["Registered User"] --> B["Submit Instructor Application"]
    B --> C{"Admin Reviews Application"}
    C -->|"Rejected (reason required)"| D["History Preserved; User May Resubmit New Application"]
    D --> B
    C -->|"Approved"| E["Instructor Profile Active"]
    E --> F["Create Draft Course"]
    F --> G["Add Phases, Topics, YouTube Videos & Private Docs"]
    G --> H["Submit Course for Moderation"]
    H --> I{"Admin Reviews Course Version"}
    I -->|"Rejected (reason required)"| J["Correct Course & Resubmit New Version"]
    J --> H
    I -->|"Approved"| K["Course Active in Public Catalogue"]
    K --> L["Student Initiates Course Purchase"]
    L --> M{"Escrow Funding Confirmed?"}
    M -->|"Pending / Failed / Insufficient Balance"| N["No Access Granted"]
    M -->|"Funded in Escrow"| O["Outbox Creates Active Entitlement Immediately"]
    O --> P["Student Accesses Videos & Private Resources"]
    P --> Q["Progress Saved (90% Unique Coverage = Watched)"]
    P --> R{"Buyer Opens Dispute?"}
    R -->|"Yes"| S["Dispute Under Admin Review (Access & Funds Preserved)"]
    S -->|"Admin Cancels & Refunds"| T["Refund to Buyer Wallet + Entitlement revoked_refund"]
    S -->|"Resolved / Dismissed"| U["Proceed with Normal Lifecycle"]
    O --> V["Buyer Confirms Delivery (0% Progress Allowed)"]
    V --> W["Instructor Confirms Delivery"]
    W --> X["Admin Closes Escrow Order"]
    X --> Y["Funds Released to Instructor; Entitlement Stays Active"]
    K --> Z["Instructor Withdraws Course"]
    Z --> Z1["New Purchases Blocked; Existing Buyers Retain Access"]
```

---

## 3. Instructor Application and Approval

- **Who can apply:** Any authenticated user (`POST /api/academy/instructor-applications`).
- **One pending rule:** A user may have only one `pending` application at a time (enforced via DB uniqueness/transaction locking; concurrent duplicates return `409`).
- **Resubmission:** A rejected applicant may submit a **new** application record. Previous rejected rows and admin rejection reasons are never overwritten.
- **Admin review:** Only `requireAdmin` can list, view, approve, or reject applications. Admins cannot approve their own applications (`403`). Rejections require a meaningful reason (`400` otherwise).
- **Suspension:** Admins can suspend an approved instructor (`POST /api/academy/admin/instructors/:userId/suspend`). Suspended instructors immediately fail `requireApprovedInstructor` (`403`).
- **Tables:** `instructor_applications`, `instructor_profiles`, `academy_audit_logs`.

---

## 4. Course Creation and Curriculum Management

Hierarchy:

```text
Course (academy_courses)
  └── Phase (academy_phases)
        └── Topic (academy_topics)
              ├── YouTube Video Lessons (academy_videos)
              └── Private Learning Resources (academy_learning_resources)
```

- **Draft-only creation & editing:** Every new course starts as `draft`. Courses cannot be edited while `pending_review` (`409`) or silently altered after approval.
- **Approved-course updates:** Create or resume an update draft with `POST /api/academy/instructor/courses/:courseId/update-draft`. Edit the working curriculum through the authoring endpoints and submit with `POST /api/academy/instructor/courses/:courseId/versions`. The approved pointer does not change while pending or rejected; administrator approval publishes the new snapshot to existing course entitlements.
- **Ownership:** All mutations verify `course.instructor_id === req.user.id` (`403` otherwise).
- **YouTube videos:** Only validated YouTube URLs are accepted; videos are never downloaded or stored in Hulu Market storage.
- **Learning resources:** Stored exclusively via `PrivateStorageAdapter` (never under public uploads). Allowed formats: **PDF, DOC, DOCX**. **ZIP uploads are prohibited** and rejected alongside fake file signatures.

---

## 5. Course Submission and Admin Moderation

- **Submission:** Approved instructors submit complete draft courses via `POST /api/academy/instructor/courses/:courseId/submit` (enters `pending_review`). Pending submissions can be withdrawn via `POST /api/academy/instructor/courses/:courseId/withdraw-submission`.
- **Admin moderation:** `requireAdmin` approves (`POST /api/academy/admin/course-versions/:versionId/approve`) or rejects with a required reason (`POST /api/academy/admin/course-versions/:versionId/reject`). Row locks prevent conflicting concurrent decisions.
- **Immutable versions (`academy_course_versions`):** Each submission creates a snapshot of course metadata, price, learning objectives, and curriculum (`curriculum_snapshot_json`).
- **Update classification:**
  - **Correction / improvement:** Fixes errors or clarifies existing content within original objectives — free to existing buyers once approved.
  - **Scope expansion (within original objectives):** Approved updates within the original advertised learning objectives — free to existing buyers.
  - **New course (distinct objectives):** Requires separate course creation, approval, and purchase.
- **Withdrawal:** `POST /api/academy/instructor/courses/:courseId/withdraw` stops new purchases (`400`) without revoking existing buyers' access or historical versions.

---

## 6. Academy Catalogue and Frontend Learning Journey

### Existing Frontend Routes
| Route | Purpose |
|---|---|
| `/educational-videos` | Main Academy catalogue (fetches live approved courses via `GET /api/academy/courses` alongside existing preview dataset) |
| `/educational-videos/[slug]` | Course overview, phase list, purchase action (`CoursePurchaseAction`), and live course progress summary |
| `/educational-videos/[slug]/phases/[phaseNumber]` | Phase topics, authorized private resource downloads, phase progress bar, and green/red video pills |
| `/educational-videos/[slug]/phases/[phaseNumber]/topics/[topicNumber]/videos/[videoNumber]` | Video lesson page with `TrackedYouTubePlayer`, watched/unwatched badge, playlist indicators, and Previous/Next lesson navigation |
| `/educational-videos/my-learning` | Buyer Academy dashboard (active/revoked courses & purchase history) |
| `/dashboard?section=academy` | Main Dashboard Academy section: instructor overview, application history, course authoring, and moderation status |
| `/educational-videos/instructor` | Legacy route; redirects to the Dashboard Academy section |
| `/educational-videos/admin` | Admin Academy operations dashboard (stats, read-only escrow volume, outbox retry trigger) |

Brand palette preserved across all Academy views: **Gold `#D4AF37`**, **Dark Navy `#0B0F17`**, **White `#FFFFFF`**, **Teal `#159B87`**.

---

## 7. Course Purchasing and Escrow

- **No second financial system:** Reuses `users.balance`, `users.locked_balance`, `escrow_orders`, and `escrow_messages`.
- **Purchase flow (`POST /api/academy/courses/:courseId/purchase`):**
  1. Checks `isAcademyPurchasingEnabled()` (returns `503` in production unless `ACADEMY_PURCHASING_ENABLED="true"`).
  2. Derives `buyerId` strictly from JWT; ignores client-supplied `buyerId`, `instructorId`, `price`, and `status`.
  3. Locks `academy_courses` (`FOR UPDATE`), verifies `status = 'active'` and valid `approved_version_id`, rejects self-purchase (`400`).
  4. Reads authoritative price from `academy_course_versions`.
  5. Atomically checks & moves funds from `users.balance` to `users.locked_balance`.
  6. Creates one `escrow_orders` row (`listing_type = 'academy-course'`, `platform = 'ACADEMY'`, `status = 'processing'`) and one `academy_course_orders` snapshot row.
  7. Emits `emitAcademyFundingConfirmedHook` inside the transaction to enqueue & process the entitlement outbox event immediately.
- **Duplicate/concurrency protection:** `uq_aco_idempotency (buyer_id, idempotency_key)` replays existing orders safely (`200`), and `uq_aco_active_purchase` rejects concurrent duplicate purchases (`409`).

| Concept | Meaning |
|---|---|
| **Payment confirmation** | Funds atomically locked in `users.locked_balance` & `escrow_orders` created |
| **Learning access** | `academy_course_entitlements.status = 'active'` created immediately after confirmed funding |
| **Delivery confirmation** | Buyer & instructor confirm access/delivery of promised materials (0% video progress allowed) |
| **Instructor payout** | Existing escrow settlement releases `locked_balance` to instructor `balance` on admin close/approve |

---

## 8. Course Entitlements and Secure Learning Access

- **Entitlement (`academy_course_entitlements`):** Grants access to one complete course per `(buyer_id, course_id)`. Enforced via unique generated key `uq_ace_active_buyer_course`.
- **Lifecycle:** `active` → `revoked_refund` (on confirmed refund) or `suspended` (admin action). Historical rows are preserved.
- **Lifetime access & updates:** Access checks evaluate `(buyer_id, course_id)` against the latest `approved_version_id`, so existing buyers receive approved updates free and keep access if a course is later `withdrawn`.
- **Disputes & refunds:** Opening a dispute alone does **not** revoke access. Only a confirmed admin refund (`PATCH /api/escrow/orders/:id/action` with `action: 'cancel'`) triggers `refund_confirmed` to set `revoked_refund`. Replayed `funding_confirmed` events return `deferred_refunded` and cannot reactivate refunded orders.
- **7-step private resource streaming (`GET /api/academy/learn/:courseId/resources/:resourceId/download`):** Checks JWT, valid IDs, approved course version, active entitlement, resource-to-course ownership, membership in the approved `curriculum_snapshot_json`, and streams bytes via `PrivateStorageAdapter` with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store, max-age=0`. Raw `storage_key` values are never exposed.

---

## 9. Learning Content and Progress Tracking

- **Video host:** YouTube only, rendered via the YouTube IFrame Player API in `TrackedYouTubePlayer.tsx`.
- **Completion rule:** A video becomes **watched (`is_watched = true`)** only when the union of unique watched intervals reaches **at least 90%** of `duration_seconds` (`COMPLETION_THRESHOLD_PERCENT = 90`).
- **Anti-skipping protections (`playbackTracker.ts` + `academyProgress.service.ts`):**
  - Paused, buffering, and unstarted time are ignored.
  - Seeks (`> 3.5s` jump) split segments without counting skipped gaps.
  - Replaying already-watched intervals does not inflate unique coverage.
  - Single interval length capped at `65s` server-side; max `200` intervals per update.
  - Stale `clientUpdatedAtMs` cannot overwrite newer `last_position_seconds`.
  - `INSERT IGNORE` precedes `SELECT ... FOR UPDATE` to prevent InnoDB gap-lock deadlocks on concurrent first-writes.
- **Sync & resume:** Local sampling every `1s`; throttled backend `PUT` every `12s`, on pause/ended, and on unmount. Failed intervals are re-queued on network error.
- **Indicators & aggregation:** Green = watched, Red = unwatched. Aggregations return `totalVideos`, `completedVideos`, `remainingVideos`, and `completionPercent` at topic, phase, and course levels (`0%` for zero-video courses).

---

## 10. Course Delivery, Disputes and Settlement

1. Escrow funding is confirmed → entitlement becomes `active` immediately.
2. Buyer inspects approved course materials (watching every video is **not** required for delivery).
3. Buyer confirms completion (`PATCH /api/escrow/orders/:id/confirm`, `{ role: "buyer" }`).
4. Instructor confirms delivery (`PATCH /api/escrow/orders/:id/confirm`, `{ role: "seller" }`).
5. Authorized admin closes the order (`PATCH /api/escrow/orders/:id/close`) — rejected (`400`) before both confirmations; releases funds from buyer `locked_balance` to instructor `balance`; updates `academy_course_orders.funding_state = 'released'`; **retains buyer entitlement as `active`**.
6. Automated escrow chat messages use Academy-specific wording (`"Academy course materials"`).
7. **Disputes (`POST /api/disputes`):** Reference `escrow_orders.id`, keep internal admin notes private, and do **not** automatically revoke access or release/refund funds.

---

## 11. Dashboards and Permissions

| Dashboard | Frontend Route | Backend Endpoint | Scope & Restrictions |
|---|---|---|---|
| **Student** | `/educational-videos/my-learning` | `GET /api/academy/dashboard/buyer` | Own active/revoked/suspended courses and purchase history only |
| **Instructor** | `/dashboard?section=academy` | `GET /api/academy/dashboard/instructor` | Own courses, moderation statuses, and distinct active student counts; **no buyer PII, no financial or entitlement mutation permissions** |
| **Admin** | `/educational-videos/admin` | `GET /api/academy/admin/dashboard` | System-wide instructor/course/order/entitlement/outbox/investigation stats, read-only escrow volume, and outbox retry trigger |

---

## 12. Database Architecture

All 14 Academy tables live in MySQL (`backend/src/config/db.ts`) using `InnoDB`, `utf8mb4_unicode_ci`, and idempotent `CREATE TABLE IF NOT EXISTS` migrations:

| Table | Purpose | Key Constraints / Relationships |
|---|---|---|
| `instructor_applications` | Applicant submissions & full rejection history | FK → `users(id)`; prevents multiple concurrent pending apps |
| `instructor_profiles` | Active (`approved` / `suspended`) instructor authorization | FK → `users(id)`, `instructor_applications(id)` |
| `academy_audit_logs` | Immutable audit trail for applications, courses, moderation, access investigations, entitlements | Indexed by actor/target |
| `academy_courses` | Course identity, slug, status, `current_version`, `approved_version_id` | FK → `users(id)` (`ON DELETE RESTRICT`) |
| `academy_phases` | Ordered course phases | FK → `academy_courses(id)` |
| `academy_topics` | Ordered topics inside phases | FK → `academy_courses(id)`, `academy_phases(id)` |
| `academy_videos` | Ordered YouTube video lessons | FK → `academy_courses(id)`, `academy_topics(id)` |
| `academy_learning_resources` | Private PDF/DOC/DOCX metadata & `storage_key` | Unique `storage_key`; FK → `academy_courses(id)`, `academy_topics(id)` |
| `academy_course_versions` | Immutable moderation & curriculum snapshots | Unique `(course_id, version_number)` & pending lock |
| `academy_access_investigations` | Admin read-only access diagnoses | FK → `users(id)`, `academy_courses(id)` (`ON DELETE RESTRICT`) |
| `academy_course_orders` | Purchase snapshot bridging `escrow_orders` ↔ `academy_courses` | Unique `escrow_order_id`, `active_purchase_key`, `(buyer_id, idempotency_key)` |
| `academy_course_entitlements` | Authoritative course access (`active`, `revoked_refund`, `suspended`) | Unique `academy_course_order_id`, `escrow_order_id`, `active_entitlement_key` |
| `academy_entitlement_outbox` | Durable transactional outbox for `funding_confirmed` & `refund_confirmed` | Unique `event_key`; FK → `academy_course_orders(id)`, `escrow_orders(id)` |
| `academy_video_progress` | Per-student per-video interval union & 90% completion state | Unique `(student_id, course_id, video_id)`; FK → `users`, `academy_courses`, `academy_course_versions` |

---

## 13. Backend API Reference (`/api/academy`)

### Public Catalogue & Metadata
| Method | Route | Auth | Purpose |
|---|---|---|---|
| `GET` | `/categories` | Public | List 13 Academy expertise categories |
| `GET` | `/courses` | Public | List approved active courses (`?category=&search=`) |
| `GET` | `/courses/:slug` | Public | Public course overview (no private keys) |

### Instructor Applications & Authorization
| Method | Route | Auth | Purpose |
|---|---|---|---|
| `POST` | `/instructor-applications` | `authenticateToken` | Submit new instructor application |
| `GET` | `/instructor-applications/me` | `authenticateToken` | Applicant's full application history |
| `GET` | `/instructor-applications/me/latest` | `authenticateToken` | Applicant's latest application status |
| `GET` | `/instructor/me` | `authenticateToken` + `requireApprovedInstructor` | Verify active approved instructor status |

### Instructor Course & Curriculum Authoring
| Method | Route | Auth | Purpose |
|---|---|---|---|
| `POST` / `GET` | `/instructor/courses` | Approved Instructor | Create draft course / list own courses |
| `GET` / `PATCH` / `DELETE` | `/instructor/courses/:courseId` | Approved Instructor (owner) | Read / edit / delete eligible draft course |
| `POST` / `PATCH` / `DELETE` | `/instructor/courses/:courseId/phases...` | Approved Instructor (owner) | Create, reorder, update, delete phases |
| `POST` / `PATCH` / `DELETE` | `/instructor/courses/:courseId/phases/:phaseId/topics...` | Approved Instructor (owner) | Create, reorder, update, delete topics |
| `POST` / `PATCH` / `DELETE` | `/instructor/courses/:courseId/topics/:topicId/videos...` | Approved Instructor (owner) | Create, reorder, update, delete YouTube videos |
| `POST` | `/instructor/courses/:courseId/topics/:topicId/resources` | Approved Instructor (owner) + `digitalFileUploadLimiter` | Upload private PDF/DOC/DOCX resource |
| `PATCH` | `/instructor/courses/:courseId/topics/:topicId/resources/reorder` | Approved Instructor (owner) | Reorder learning resources |
| `PATCH` / `DELETE` | `/instructor/courses/:courseId/resources/:resourceId` | Approved Instructor (owner) | Rename or remove a resource; approved snapshot resources remain archived |

### Submission, Versioning & Reporting
| Method | Route | Auth | Purpose |
|---|---|---|---|
| `POST` | `/instructor/courses/:courseId/submit` | Approved Instructor (owner) | Submit draft for review |
| `GET` | `/instructor/courses/:courseId/submissions` | Approved Instructor (owner) | View moderation history |
| `POST` | `/instructor/courses/:courseId/withdraw-submission` | Approved Instructor (owner) | Withdraw pending submission |
| `POST` | `/instructor/courses/:courseId/update-draft` | Approved Instructor (owner) | Create or resume an editable draft for an approved course |
| `POST` | `/instructor/courses/:courseId/versions` | Approved Instructor (owner) | Submit update version for approved course |
| `POST` | `/instructor/courses/:courseId/withdraw` | Approved Instructor (owner) | Withdraw published course from new sales |
| `GET` | `/instructor/reports/summary` | Approved Instructor | Own authoritative course & moderation counts |

### Admin Management, Moderation & Investigations
| Method | Route | Auth | Purpose |
|---|---|---|---|
| `GET` | `/admin/instructor-applications` | `requireAdmin` | List applications |
| `GET` | `/admin/instructor-applications/:id` | `requireAdmin` | Application details |
| `POST` | `/admin/instructor-applications/:id/approve` | `requireAdmin` | Approve application (self-approval blocked) |
| `POST` | `/admin/instructor-applications/:id/reject` | `requireAdmin` | Reject with required reason |
| `POST` | `/admin/instructors/:userId/suspend` | `requireAdmin` | Suspend approved instructor |
| `GET` | `/admin/instructors` | `requireAdmin` | Search/filter/paginate instructors |
| `GET` | `/admin/instructors/:userId` | `requireAdmin` | Full instructor profile, history, courses, audit logs |
| `GET` | `/admin/instructors/:userId/report` | `requireAdmin` | Instructor report (`404` if profile missing) |
| `GET` | `/admin/course-submissions` | `requireAdmin` | List course submissions |
| `GET` | `/admin/courses/:courseId` | `requireAdmin` | Inspect course moderation details |
| `POST` | `/admin/course-versions/:versionId/approve` | `requireAdmin` | Approve course version |
| `POST` | `/admin/course-versions/:versionId/reject` | `requireAdmin` | Reject course version with reason |
| `POST` / `GET` | `/admin/access-investigations` | `requireAdmin` | Create (strictly validated order/course/buyer) & list access investigations |
| `POST` | `/admin/entitlements/retry-outbox` | `requireAdmin` | Retry pending/failed outbox events |
| `GET` | `/admin/entitlements` | `requireAdmin` | Paginated entitlement inspection |
| `GET` | `/admin/audit-logs` | `requireAdmin` | Inspect Academy audit logs |

### Purchasing, Entitlements, Learning, Progress & Dashboards
| Method | Route | Auth / Limiter | Purpose |
|---|---|---|---|
| `POST` | `/courses/:courseId/purchase` | `authenticateToken` + `academyPurchaseLimiter` (`20/15m`) | Purchase approved course via escrow |
| `GET` | `/purchases/my` | `authenticateToken` | Own purchase history |
| `GET` | `/courses/:courseId/purchase-status` | `authenticateToken` | Own purchase/entitlement status |
| `GET` | `/entitlements/my` | `authenticateToken` | Own entitlements |
| `GET` | `/courses/:courseId/access` | `authenticateToken` | Check active access to course |
| `GET` | `/learn/:slug` | `authenticateToken` | Authorized full curriculum |
| `GET` | `/learn/:slug/phases/:phaseNumber/topics/:topicNumber/videos/:videoNumber` | `authenticateToken` | Authorized lesson detail |
| `GET` | `/learn/:courseId/resources/:resourceId/download` | `authenticateToken` + `academyResourceDownloadLimiter` (`30/1m`) | Stream authorized private resource |
| `PUT` | `/learn/:courseId/videos/:videoId/progress` | `authenticateToken` + `academyProgressLimiter` (`30/1m`) | Save playback intervals & 90% completion |
| `GET` | `/learn/:courseId/videos/:videoId/progress` | `authenticateToken` | Retrieve single lesson progress |
| `GET` | `/learn/:slug/progress` | `authenticateToken` | Aggregated topic/phase/course progress |
| `GET` | `/dashboard/buyer` | `authenticateToken` | Buyer dashboard |
| `GET` | `/dashboard/instructor` | Approved Instructor | Instructor dashboard |
| `GET` | `/admin/dashboard` | `requireAdmin` | Admin dashboard |

### Reused Marketplace Escrow & Dispute Routes
- `PATCH /api/escrow/orders/:id/confirm` (buyer & instructor confirmations)
- `PATCH /api/escrow/orders/:id/close` (admin closure & settlement)
- `PATCH /api/escrow/orders/:id/action` (admin approve / cancel & refund)
- `POST /api/disputes` (dispute creation)

---

## 14. Security and Business Rules

- **Strict JWT Identity:** `authenticateToken` rejects missing/invalid tokens and requires `JWT_SECRET` (min 32 chars) in production with no dev fallback.
- **Strict ID Validation:** `parsePositiveId` accepts only positive integers matching `/^[1-9]\d*$/` (rejecting `"12abc"`, `"-1"`, `"0"`, `"1.5"` with `400`).
- **Ownership & IDOR Protection:** Every course, resource, order, investigation, progress, and dashboard query verifies ownership strictly on the backend.
- **Rate Limiting:** Per-user (IP fallback) `express-rate-limit` on upload (`digitalFileUploadLimiter`), purchase (`20/15m`), resource download (`30/1m`), and progress sync (`30/1m`).
- **Financial & Concurrency Integrity:** Atomic wallet debits, `FOR UPDATE` row locking, DB unique keys (`uq_aco_active_purchase`, `uq_ace_active_buyer_course`, `uq_aeo_event_key`, `uq_avp_student_course_video`), and replay-immune outbox processing.

---

## 15. Configuration and Deployment

| Environment Variable | Purpose | Production Default |
|---|---|---|
| `ACADEMY_PURCHASING_ENABLED` | Controls whether `POST /api/academy/courses/:courseId/purchase` is open | **Disabled (`503`)** unless explicitly set to `"true"` |
| `JWT_SECRET` | Signs and verifies auth JWTs | Required (`>= 32` chars; no dev fallback) |
| `NODE_ENV` | Controls production guards (`JWT_SECRET`, purchasing gate) | Set to `production` |
| `S3_BUCKET_NAME`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | S3-compatible private object storage for learning resources | Required for persistent private files (never commit values) |

*(No actual secret values are included in this documentation.)*

---

## 16. Testing and Verification

Executed verification suites (`backend/src/tests/`, all **PASS** in the Phase 10A run):

| Test Suite | Passed | Failed | Coverage |
|---|---:|---:|---|
| `academy_phase1_instructor_verification.js` | 17 | 0 | Applications, approval/rejection, resubmission, suspension, concurrency |
| `academy_phase2_courses_verification.js` | 9 | 0 | Draft authoring, phases/topics/videos, PDF/DOC/DOCX upload, ZIP rejection |
| `academy_phase3_moderation_verification.js` | 13 | 0 | Submission, review, versioning, public catalogue eligibility |
| `academy_phase4_admin_verification.js` | 5 | 0 | Admin instructor list/details, reporting, read-only access investigation |
| `academy_phase5_purchasing_verification.js` | 9 | 0 | Public visibility, price spoofing, idempotency, concurrency, prod `503` gate |
| `academy_phase6_entitlements_verification.js` | 5 | 0 | Funding entitlement creation, outbox retry, IDOR, v2 updates, refund revocation |
| `academy_phase7_dashboards_verification.js` | 3 | 0 | Buyer/instructor/admin dashboards, PII exclusion, read-only escrow summary |
| `academy_phase8_progress_verification.js` | 6 | 0 | Interval union, anti-skip, 90% completion, stale/concurrent writes, aggregation |
| `academy_phase9_escrow_settlement_verification.js` | 4 | 0 | Role-enforced delivery (0% progress), closure settlement, disputes, withdrawal |
| `academy_phase10a_security_verification.js` | 3 | 0 | A-MED-01 ownership validation, A-LOW-01 strict IDs/`404`, A-MED-02 `429` limits |
| `escrow_chat_lifecycle_verification.js` | 52 | 0 | Existing marketplace escrow chat lifecycle & concurrency |
| `help_center_phase1_verification.js` | 34 | 0 | Existing Help Center regression |
| **Total Executed** | **160** | **0** | **100% PASS** |

*(Other non-Academy suites present in `backend/src/tests/` were not executed as part of Academy Phase 10A.)*

- **Backend build:** `cd backend && npm run build` — passed (exit code `0`).
- **Frontend build:** `cd frontend && npm run build` — passed in Phase 8 (`39` routes built; zero frontend changes in Phases 9–10A).

---

## 17. Known Limitations and Future Considerations

- **Unlisted YouTube URLs:** Cannot provide DRM; entitled buyers can copy/share URLs externally.
- **Browser playback telemetry:** Originating from the YouTube IFrame Player API in the browser; server-side interval validation mitigates obvious abuse but cannot cryptographically prove human attention.
- **In-memory rate limiters:** `express-rate-limit` counters are per Node process; multi-instance horizontal scaling would require a shared Redis store.
- **Production purchasing gate:** Remains intentionally disabled (`ACADEMY_PURCHASING_ENABLED` unset/`false`) until explicitly enabled by the project owner.

---

## 18. Complete Academy Lifecycle Summary

```mermaid
flowchart LR
    U["User"] -->|"Apply"| IA["Instructor App"] -->|"Admin Approve"| IP["Instructor Profile"]
    IP -->|"Draft + Curriculum"| CS["Submission & Moderation"]
    CS -->|"Admin Approve"| PUB["Published Course"]
    PUB -->|"Escrow Purchase"| EO["Escrow Order"]
    EO -->|"Funding Confirmed"| ENT["Active Entitlement"]
    ENT -->|"90% Coverage"| PROG["Progress Saved"]
    ENT -->|"Buyer + Instructor Confirm"| CLOSE["Admin Close & Payout"]
```

### Glossary
- **Entitlement:** Authoritative database record (`academy_course_entitlements`) granting a buyer access to a complete course.
- **Transactional Outbox:** `academy_entitlement_outbox` table guaranteeing reliable, idempotent processing of `funding_confirmed` and `refund_confirmed` events.
- **Immutable Version:** Snapshot stored in `academy_course_versions` preserving the exact curriculum and price approved by an admin.
- **Unique Watched Coverage:** Disjoint union of verified playback segments (`watched_intervals_json`) divided by `duration_seconds`; reaching `>= 90%` marks a video watched.
