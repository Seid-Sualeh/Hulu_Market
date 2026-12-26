import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { createApp } from "../app.js";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FAIL] ${name}`, err);
    failed += 1;
  }
}

async function createTestUser(email: string, role: "user" | "admin"): Promise<{ id: number; token: string }> {
  const hash = await bcrypt.hash("TestPass123!", 10);
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role)
     VALUES ('Test', 'User', ?, '+251911000000', ?, 0, ?)`,
    [email, hash, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

function validAppPayload(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Abebe Bikila",
    headline: "Senior Full-Stack & Database Instructor",
    biography:
      "Over 8 years of teaching web development, relational databases, and practical engineering in Ethiopia.",
    expertiseCategories: ["Full-Stack Development", "Database Administration"],
    portfolioUrl: "https://example.com/abebe-portfolio",
    ownershipDeclared: true,
    ...overrides,
  };
}

async function run() {
  await initDatabase();

  const app = createApp("http://localhost:3000");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const suffix = Date.now();
  const user1 = await createTestUser(`acad_u1_${suffix}@test.local`, "user");
  const user2 = await createTestUser(`acad_u2_${suffix}@test.local`, "user");
  const user3 = await createTestUser(`acad_u3_${suffix}@test.local`, "user");
  const user4 = await createTestUser(`acad_u4_${suffix}@test.local`, "user");
  const admin1 = await createTestUser(`acad_adm1_${suffix}@test.local`, "admin");
  const admin2 = await createTestUser(`acad_adm2_${suffix}@test.local`, "admin");
  const createdUserIds = [user1.id, user2.id, user3.id, user4.id, admin1.id, admin2.id];

  let app1Id = 0;
  let app2FirstId = 0;
  let app2SecondId = 0;

  try {
    await test("Public Academy categories include the Other option", async () => {
      const res = await fetch(`${baseUrl}/api/academy/categories`);
      assert.equal(res.status, 200);
      const data = (await res.json()) as { categories: string[] };
      assert.ok(data.categories.includes("Other"));
      assert.equal(data.categories.length, 14);
    });

    // 1. Registered user submits a valid application
    await test("1. Registered user submits a valid instructor application (201)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user1.token}`,
        },
        body: JSON.stringify(validAppPayload()),
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as {
        success: boolean;
        isResubmission: boolean;
        application: {
          id: number;
          status: string;
          userId: number;
          expertiseCategories: string[];
        };
      };
      assert.equal(data.success, true);
      assert.equal(data.isResubmission, false);
      assert.equal(data.application.status, "pending");
      assert.equal(data.application.userId, user1.id);
      app1Id = data.application.id;
    });

    await test("Instructor application stores a custom expertise category", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user4.token}`,
        },
        body: JSON.stringify(
          validAppPayload({
            expertiseCategories: ["Web Development"],
            otherExpertiseCategory: "Renewable Energy",
          })
        ),
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as {
        application: { expertiseCategories: string[] };
      };
      assert.deepEqual(data.application.expertiseCategories, [
        "Web Development",
        "Renewable Energy",
      ]);
    });

    await test("The Other sentinel cannot be submitted without a custom name", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user4.token}`,
        },
        body: JSON.stringify(
          validAppPayload({
            expertiseCategories: ["Other"],
            otherExpertiseCategory: null,
          })
        ),
      });
      assert.equal(res.status, 400);
    });

    // 2. Unauthenticated user cannot submit
    await test("2. Unauthenticated user cannot submit application (401)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validAppPayload()),
      });
      assert.equal(res.status, 401);
    });

    // 3. User cannot submit a second application while one is pending
    await test("3. User cannot submit a second application while one is pending (409)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user1.token}`,
        },
        body: JSON.stringify(validAppPayload({ headline: "Duplicate Attempt" })),
      });
      assert.equal(res.status, 409);
    });

    // 4. Applicant cannot submit an application for another user (spoofed userId ignored)
    await test("4. Spoofed client userId is ignored; JWT userId is enforced", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user2.token}`,
        },
        body: JSON.stringify(validAppPayload({ userId: user3.id, status: "approved" })),
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as any;
      assert.equal(data.application.userId, user2.id);
      assert.equal(data.application.status, "pending");
      app2FirstId = data.application.id;
    });

    // 5. Admin can retrieve pending applications
    await test("5. Admin can retrieve pending applications (200)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/admin/instructor-applications?status=pending`, {
        headers: { Authorization: `Bearer ${admin1.token}` },
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as any;
      assert.ok(data.applications.some((a: any) => a.id === app1Id));
      assert.ok(data.applications.some((a: any) => a.id === app2FirstId));
    });

    // 6. Non-admin cannot review applications
    await test("6. Non-admin cannot list or review applications (403)", async () => {
      const listRes = await fetch(`${baseUrl}/api/academy/admin/instructor-applications`, {
        headers: { Authorization: `Bearer ${user1.token}` },
      });
      assert.equal(listRes.status, 403);

      const appRes = await fetch(
        `${baseUrl}/api/academy/admin/instructor-applications/${app1Id}/approve`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${user1.token}` },
        }
      );
      assert.equal(appRes.status, 403);
    });

    // 14a. Pending applicant cannot access instructor-only operations
    await test("14a. Pending applicant cannot access instructor-only endpoint (403)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/me`, {
        headers: { Authorization: `Bearer ${user1.token}` },
      });
      assert.equal(res.status, 403);
    });

    // 7 & 8. Admin approves application -> applicant receives instructor authorization
    await test("7 & 8. Admin approves application and applicant passes requireApprovedInstructor", async () => {
      const approveRes = await fetch(
        `${baseUrl}/api/academy/admin/instructor-applications/${app1Id}/approve`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${admin1.token}` },
        }
      );
      assert.equal(approveRes.status, 200);
      const approveData = (await approveRes.json()) as any;
      assert.equal(approveData.application.status, "approved");
      assert.equal(approveData.instructorProfile.status, "approved");

      const instRes = await fetch(`${baseUrl}/api/academy/instructor/me`, {
        headers: { Authorization: `Bearer ${user1.token}` },
      });
      assert.equal(instRes.status, 200);
      const instData = (await instRes.json()) as any;
      assert.equal(instData.instructor.userId, user1.id);
      assert.equal(instData.instructor.status, "approved");
    });

    // 10. Rejection without a reason is rejected by validation
    await test("10. Admin rejection without meaningful reason fails validation (400)", async () => {
      const res = await fetch(
        `${baseUrl}/api/academy/admin/instructor-applications/${app2FirstId}/reject`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin1.token}`,
          },
          body: JSON.stringify({ reason: "no" }),
        }
      );
      assert.equal(res.status, 400);
    });

    // 9. Admin rejects application with a reason
    await test("9. Admin rejects application with meaningful reason (200)", async () => {
      const res = await fetch(
        `${baseUrl}/api/academy/admin/instructor-applications/${app2FirstId}/reject`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin1.token}`,
          },
          body: JSON.stringify({
            reason: "Please provide a valid portfolio link and clearer teaching background.",
          }),
        }
      );
      assert.equal(res.status, 200);
      const data = (await res.json()) as any;
      assert.equal(data.application.status, "rejected");
    });

    // 14b. Rejected applicant cannot access instructor-only operations
    await test("14b. Rejected applicant cannot pass instructor authorization (403)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/me`, {
        headers: { Authorization: `Bearer ${user2.token}` },
      });
      assert.equal(res.status, 403);
    });

    // 11, 12, 13. Rejected applicant resubmits -> creates new row, preserves old rejected row
    await test("11-13. Rejected applicant resubmits creating new record while preserving old rejected row", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user2.token}`,
        },
        body: JSON.stringify(
          validAppPayload({
            headline: "Updated Full-Stack Instructor Profile",
            portfolioUrl: "https://example.com/updated-portfolio",
          })
        ),
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as any;
      assert.equal(data.isResubmission, true);
      app2SecondId = data.application.id;
      assert.notEqual(app2SecondId, app2FirstId);

      const meRes = await fetch(`${baseUrl}/api/academy/instructor-applications/me`, {
        headers: { Authorization: `Bearer ${user2.token}` },
      });
      const meData = (await meRes.json()) as any;
      assert.equal(meData.applications.length, 2);
      const oldApp = meData.applications.find((a: any) => a.id === app2FirstId);
      const newApp = meData.applications.find((a: any) => a.id === app2SecondId);
      assert.equal(oldApp.status, "rejected");
      assert.match(oldApp.rejectionReason, /portfolio link/i);
      assert.equal(newApp.status, "pending");
    });

    // 15. Suspended instructor cannot pass instructor authorization
    await test("15. Suspended instructor cannot pass requireApprovedInstructor (403)", async () => {
      const suspRes = await fetch(
        `${baseUrl}/api/academy/admin/instructors/${user1.id}/suspend`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin1.token}`,
          },
          body: JSON.stringify({
            reason: "Temporarily suspended during policy compliance review.",
          }),
        }
      );
      assert.equal(suspRes.status, 200);

      const instRes = await fetch(`${baseUrl}/api/academy/instructor/me`, {
        headers: { Authorization: `Bearer ${user1.token}` },
      });
      assert.equal(instRes.status, 403);
    });

    // 16. Applicant cannot approve their own application (even if admin)
    await test("16. Admin applicant cannot approve their own application (403)", async () => {
      const subRes = await fetch(`${baseUrl}/api/academy/instructor-applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin1.token}`,
        },
        body: JSON.stringify(validAppPayload({ fullName: "Admin Applicant" })),
      });
      assert.equal(subRes.status, 201);
      const subData = (await subRes.json()) as any;

      const selfApproveRes = await fetch(
        `${baseUrl}/api/academy/admin/instructor-applications/${subData.application.id}/approve`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${admin1.token}` },
        }
      );
      assert.equal(selfApproveRes.status, 403);
    });

    // 17. Concurrent duplicate submissions cannot create multiple pending applications
    await test("17. Concurrent duplicate submissions allow only 1 pending application", async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          fetch(`${baseUrl}/api/academy/instructor-applications`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${user3.token}`,
            },
            body: JSON.stringify(validAppPayload({ fullName: "Concurrent User" })),
          })
        )
      );
      const statuses = responses.map((r) => r.status);
      const createdCount = statuses.filter((s) => s === 201).length;
      const conflictCount = statuses.filter((s) => s === 409).length;
      assert.equal(createdCount, 1);
      assert.equal(conflictCount, 4);

      const [pendingRows] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM instructor_applications WHERE user_id = ? AND status = 'pending'",
        [user3.id]
      );
      assert.equal(pendingRows.length, 1);
    });

    // 18. Conflicting concurrent admin decisions cannot produce inconsistent status
    await test("18. Conflicting concurrent admin decisions allow exactly 1 decision", async () => {
      const [approveRes, rejectRes] = await Promise.all([
        fetch(`${baseUrl}/api/academy/admin/instructor-applications/${app2SecondId}/approve`, {
          method: "POST",
          headers: { Authorization: `Bearer ${admin1.token}` },
        }),
        fetch(`${baseUrl}/api/academy/admin/instructor-applications/${app2SecondId}/reject`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin2.token}`,
          },
          body: JSON.stringify({
            reason: "Concurrent rejection check for atomic review locking.",
          }),
        }),
      ]);

      const pair = [approveRes.status, rejectRes.status].sort((a, b) => a - b);
      assert.deepEqual(pair, [200, 409]);
    });

    // 19. Notifications and audit records are created correctly
    await test("19. Notifications and audit records are created for submissions and decisions", async () => {
      const [notifRows] = await pool.query<RowDataPacket[]>(
        "SELECT id, title FROM notifications WHERE user_id IN (?, ?)",
        [user1.id, user2.id]
      );
      assert.ok(notifRows.length >= 4);

      const auditRes = await fetch(`${baseUrl}/api/academy/admin/audit-logs?limit=50`, {
        headers: { Authorization: `Bearer ${admin1.token}` },
      });
      assert.equal(auditRes.status, 200);
      const auditData = (await auditRes.json()) as any;
      const actions = new Set(auditData.logs.map((l: any) => l.action));
      assert.ok(actions.has("instructor_application_submitted"));
      assert.ok(actions.has("instructor_application_resubmitted"));
      assert.ok(actions.has("instructor_application_approved"));
      assert.ok(actions.has("instructor_application_rejected"));
      assert.ok(actions.has("instructor_suspended"));
    });
  } finally {
    // Clean up test rows in dependency order
    await pool.query("DELETE FROM academy_audit_logs WHERE target_user_id IN (?) OR actor_id IN (?)", [
      createdUserIds,
      createdUserIds,
    ]);
    await pool.query("DELETE FROM notifications WHERE user_id IN (?)", [createdUserIds]);
    await pool.query("DELETE FROM instructor_profiles WHERE user_id IN (?)", [createdUserIds]);
    await pool.query("DELETE FROM instructor_applications WHERE user_id IN (?)", [createdUserIds]);
    await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);

    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    await pool.end();
  }

  console.log(`\n=== ACADEMY PHASE 1 INSTRUCTOR VERIFICATION: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(async (err) => {
  console.error("Fatal test error:", err);
  try {
    await pool.end();
  } catch {}
  process.exit(1);
});
