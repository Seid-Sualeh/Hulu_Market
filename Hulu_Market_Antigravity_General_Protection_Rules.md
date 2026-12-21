# Hulu Market — Antigravity General Project Protection Rules

**Mandatory reading before every task**

Antigravity must read this file completely before inspecting, planning, editing, generating, refactoring, or implementing anything in the Hulu Market repository.

These rules apply to every task, every phase, and every new Antigravity session. They remain in force unless the user explicitly authorizes a specific exception in the current task.

---

## 1. Default rule: inspect first, change nothing without permission

1. Read this file before starting any work.
2. Read the user's current task carefully and identify exactly what is authorized.
3. Inspect relevant existing files and architecture before proposing changes.
4. Do not assume a requested visual or feature change authorizes changes to unrelated code.
5. Do not edit, create, delete, move, rename, reformat, or refactor files until the permitted scope is clear.
6. If it is ambiguous whether code changes are allowed, STOP and ask the user.
7. Make the smallest possible change that satisfies the explicitly authorized task.
8. Never silently expand the task's scope.

**Reading or inspecting code is allowed. Changing protected code is not allowed unless the user explicitly authorizes it.**

## 2. Protected areas — do not modify by default

The following are protected. Do not change them unless the user explicitly authorizes the specific change.

### Backend and API
- API routes, endpoints, methods, request/response contracts.
- Controllers, services, repositories, middleware, validators, and handlers.
- Authentication, authorization, sessions, roles, and permissions.
- Database queries, transactions, models, schemas, migrations, indexes, and seeds.
- Wallet, payment, deposit, escrow, order, refund, payout, and settlement logic.
- File upload, storage, download, access-control, and cleanup logic.
- Notifications, messaging, dispute handling, and background jobs.
- Environment-variable names, secrets handling, deployment configuration, and integrations.

### Frontend functionality
- Frontend application code, components, pages, routes, layouts, hooks, state, and context.
- API clients, fetch calls, server actions, data models, and response mapping.
- Forms, validation, event handlers, callbacks, navigation, and user workflows.
- Authentication guards, role checks, access-control conditions, and entitlement checks.
- Loading, error, empty, success, and permission states.
- Existing responsive behavior and accessibility interactions.

### Project structure and dependencies
- File and folder names or locations.
- Package manifests, lockfiles, dependency versions, build configuration, and scripts.
- TypeScript, lint, test, and framework configuration.
- Existing tests, fixtures, and test utilities.

Do not change these merely to make a task easier or to match a design reference.

## 3. UI and design tasks

When the user asks for a design, mockup, visual concept, screenshot-based redesign, or UI description:

1. Treat supplied screenshots as visual references only.
2. Do not edit frontend code unless the user explicitly says to implement the design in the application.
3. Do not change APIs, backend logic, database structures, authentication, authorization, or business rules.
4. Do not replace existing components or workflows with non-functional mock controls.
5. Preserve the requested page sequence, information hierarchy, and interactions.
6. Use Hulu Market branding consistently:
   - Gold: `#D4AF37`
   - Dark navy: `#0B0F17`
   - White: `#FFFFFF`
   - Teal accent: `#159B87`
7. Do not copy another company's logo, brand assets, or proprietary artwork. Reproduce only the requested general layout and interaction patterns with Hulu Market branding.
8. If implementation requires changing protected frontend code, first explain the exact files and changes required and ask for permission.

**A request to design is not permission to implement. A request to implement a UI is not permission to change APIs or business logic.**

## 4. Feature implementation tasks

If the user explicitly authorizes implementation of a feature:

1. Work only within the named feature and approved files/layers.
2. Preserve existing API contracts and business logic unless the user explicitly authorizes a change to them.
3. Reuse existing services, components, validation, storage, authentication, and design conventions where appropriate.
4. Do not introduce a second implementation of an existing capability.
5. Do not add a dependency, paid service, provider, database, or infrastructure requirement without explaining the need and obtaining approval.
6. Do not perform unrelated cleanup, refactoring, formatting, or folder restructuring.
7. Do not weaken security, validation, authorization, or access controls to make the feature work.
8. If the feature cannot be implemented within the authorized scope, STOP and report the blocker. Do not work around the restriction silently.

## 5. Hulu Market business rules that must be preserved

Unless the user explicitly authorizes a change, preserve these rules:

- Existing social-media listings follow their current single-sale and transfer workflow.
- Digital products remain reusable inventory where the existing business rules define them as reusable.
- Sellers cannot purchase their own listings.
- Existing buyer, seller, and admin permissions must remain enforced by the backend.
- Escrow and wallet operations must preserve their existing authorization, atomicity, and settlement rules.
- A payment screenshot or pending order alone must not be treated as confirmed payment.
- Downloading or viewing a resource must not independently release escrow funds or close an order.
- Course purchases, if implemented, must follow the explicitly approved complete-course purchase model.
- Course access must be checked on the backend, not merely hidden or shown by frontend UI.
- Private documents and protected resources must not be exposed through public URLs or leaked storage keys.
- YouTube-hosted course videos must not be copied into Hulu Market storage unless the user separately authorizes a different architecture.
- Existing notifications, disputes, and order-specific chat permissions must remain intact.

If a new task appears to conflict with an existing business rule, STOP and ask the user which rule should take priority.

## 6. Security and privacy

- Never print, expose, commit, or copy API keys, passwords, tokens, cookies, private URLs, signing keys, or other secrets.
- Never place backend secrets in frontend code or public environment variables.
- Never weaken authentication, authorization, ownership checks, validation, rate limits, or file-access controls.
- Never trust client-supplied user IDs, seller IDs, roles, prices, payment status, or entitlement status without backend verification.
- Never expose private user, order, payment, dispute, or learning-resource data to unauthorized users.
- Do not use real customer data in screenshots, fixtures, logs, or demonstrations.
- Do not claim a security control is effective without identifying and testing the relevant backend enforcement.

If a task requires a security-sensitive change outside its authorized scope, STOP and request permission.

## 7. Required workflow before any change

Follow this sequence for every task:

### Step 1 — Read
Read this file and the user's current task.

### Step 2 — Inspect
Inspect only the relevant project files, dependencies, routes, components, APIs, and tests needed to understand the task. Do not edit anything yet.

### Step 3 — Report the plan
Before editing, report:
- What the task requires.
- Which files or components are relevant.
- Which protected areas could be affected.
- What you intend to change.
- What you explicitly will not change.
- Any risks, assumptions, or missing information.

### Step 4 — Obtain authorization when needed
If the task would modify a protected area that the user has not explicitly authorized, STOP and ask for approval.

Do not interpret silence, a screenshot, or a broad feature request as permission to change protected code.

### Step 5 — Make the smallest approved change
Only modify the approved scope. Avoid unrelated edits and preserve existing conventions.

### Step 6 — Verify
Run only relevant checks that are safe and available:
- TypeScript checks.
- Lint checks.
- Relevant unit and integration tests.
- Build checks, where appropriate.
- Regression tests for affected existing functionality.

Do not run destructive migrations, production writes, payment operations, or real customer transactions as tests.

### Step 7 — Review the diff
Inspect every changed file. Revert unrelated or unauthorized changes. Confirm that protected APIs, logic, and files were not modified.

### Step 8 — Report
Provide a factual completion report, including tests not run and remaining risks.

## 8. Stop conditions

Immediately stop without editing if:

- The task is unclear about whether implementation is authorized.
- A requested change requires modifying a protected API or business rule without explicit permission.
- A design request appears to require changing application functionality.
- The proposed solution requires a paid service or new infrastructure not approved by the user.
- Existing architecture or business rules are unclear.
- A migration or destructive operation could affect existing data.
- A test requires real payments, real customer data, or production changes.
- You discover unrelated defects outside the approved task.

Explain the issue and ask one clear question where user approval is needed.

## 9. Final report template

At the end of every task, report:

1. **Task and authorized scope**
2. **Files inspected**
3. **Files created**
4. **Files modified**
5. **Files deleted or moved** — state “None” if none.
6. **API changes** — state “None” if none.
7. **Business-logic changes** — state “None” if none.
8. **Frontend functionality changes** — state “None” if none.
9. **Security and authorization impact**
10. **Tests and builds run**, with exact results.
11. **Tests not run** and why.
12. **Regression risks or unresolved issues**
13. **Confirmation that all changes stayed within the approved scope**

Never claim that a test, build, deployment, API request, or production workflow succeeded unless it was actually executed and its result was observed. Clearly distinguish mocked tests from live-service tests.

---

## 10. Highest-priority instruction

**Protect the existing Hulu Market application first.**

Do not touch APIs, business logic, or frontend application code by default. Read and understand the existing project before acting. Make no code changes without explicit task-specific authorization. If the user's request conflicts with these rules or requires broader changes, stop and ask before proceeding.

These rules are mandatory for every Antigravity task in this repository.
