import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader } from "mysql2/promise";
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

async function createTestUser(
  firstName: string,
  lastName: string,
  email: string,
  role: "user" | "admin",
  initialBalance = 0
): Promise<{ id: number; token: string }> {
  const hash = await bcrypt.hash("TestPass123!", 10);
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, locked_balance, role)
     VALUES (?, ?, ?, '+251911000007', ?, ?, 0, ?)`,
    [firstName, lastName, email, hash, initialBalance, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

async function createInstructor(
  userId: number,
  adminId: number,
  fullName: string,
  status: "approved" | "suspended"
) {
  const [appRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_applications (
      user_id, full_name, headline, biography, expertise_categories_json,
      ownership_declared, declared_at, status, reviewed_by, reviewed_at
    ) VALUES (?, ?, 'Dashboard Instructor', 'Phase 7 test instructor.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, fullName, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at, suspended_by, suspended_at, suspension_reason)
     VALUES (?, ?, ?, ?, NOW(), ?, ?, ?)`,
    [
      userId,
      appRes.insertId,
      status,
      adminId,
      status === "suspended" ? adminId : null,
      status === "suspended" ? new Date() : null,
      status === "suspended" ? "Suspended for Phase 7 test" : null,
    ]
  );
}

async function createCourse(
  instructorId: number,
  adminId: number,
  title: string,
  slug: string,
  price: number,
  status: "draft" | "active"
) {
  const [cRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO academy_courses (
      instructor_id, title, slug, category, short_description, summary,
      learning_objectives_json, level, language, duration, artwork_variant,
      price, ownership_declared, declared_at, status, current_version
    ) VALUES (
      ?, ?, ?, 'Web Development',
      'Phase 7 dashboard verification course.',
      'Dashboard verification summary.',
      '["Verify dashboard reporting"]',
      'Beginner', 'English', '4 Weeks', 'web',
      ?, TRUE, NOW(), ?, 1
    )`,
    [instructorId, title, slug, price, status]
  );
  const courseId = cRes.insertId;

  if (status === "active") {
    const [vRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
        'Phase 7 dashboard verification course.', 'Dashboard verification summary.',
        '["Verify dashboard reporting"]', 'Beginner', 'English', '4 Weeks', 'web', ?,
        '[]', 'approved', ?, NOW(), ?, NOW()
      )`,
      [courseId, title, price, instructorId, adminId]
    );
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      vRes.insertId,
      courseId,
    ]);
  }
  return courseId;
}

async function run() {
  await initDatabase();

  const app = createApp("http://localhost:3000");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const suffix = Date.now();
  const createdUserIds: number[] = [];
  const createdEscrowOrderIds: number[] = [];

  try {
    const admin = await createTestUser("Admin", "P7", `p7_admin_${suffix}@test.local`, "admin", 0);
    const instA = await createTestUser("InstA", "P7", `p7_insta_${suffix}@test.local`, "user", 0);
    const instB = await createTestUser("InstB", "P7", `p7_instb_${suffix}@test.local`, "user", 0);
    const instSusp = await createTestUser("InstS", "P7", `p7_insts_${suffix}@test.local`, "user", 0);
    const buyerA = await createTestUser("BuyerA", "P7", `p7_buyera_${suffix}@test.local`, "user", 6000);
    const buyerB = await createTestUser("BuyerB", "P7", `p7_buyerb_${suffix}@test.local`, "user", 6000);
    createdUserIds.push(admin.id, instA.id, instB.id, instSusp.id, buyerA.id, buyerB.id);

    await createInstructor(instA.id, admin.id, "Inst A", "approved");
    await createInstructor(instB.id, admin.id, "Inst B", "approved");
    await createInstructor(instSusp.id, admin.id, "Inst Susp", "suspended");

    const courseA1 = await createCourse(instA.id, admin.id, `P7 Course A1 ${suffix}`, `p7-a1-${suffix}`, 1100, "active");
    const courseA2 = await createCourse(instA.id, admin.id, `P7 Course A2 ${suffix}`, `p7-a2-${suffix}`, 900, "active");
    await createCourse(instA.id, admin.id, `P7 Draft A3 ${suffix}`, `p7-a3-${suffix}`, 500, "draft");
    await createCourse(instB.id, admin.id, `P7 Course B1 ${suffix}`, `p7-b1-${suffix}`, 800, "active");

    // Buyer A buys Course A1 (will be released) and Course A2 (will be refunded)
    const buy1 = await fetch(`${baseUrl}/api/academy/courses/${courseA1}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${buyerA.token}` },
    });
    assert.equal(buy1.status, 201);
    const order1 = (await buy1.json()).escrowOrderId;
    createdEscrowOrderIds.push(order1);

    const buy2 = await fetch(`${baseUrl}/api/academy/courses/${courseA2}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${buyerA.token}` },
    });
    assert.equal(buy2.status, 201);
    const order2 = (await buy2.json()).escrowOrderId;
    createdEscrowOrderIds.push(order2);

    // Release order1 (retains access) and refund order2 (revokes access)
    const relRes = await fetch(`${baseUrl}/api/escrow/orders/${order1}/action`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ action: "approve", adminNotes: "Release P7" }),
    });
    assert.equal(relRes.status, 200);

    const refRes = await fetch(`${baseUrl}/api/escrow/orders/${order2}/action`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ action: "cancel", adminNotes: "Refund P7" }),
    });
    assert.equal(refRes.status, 200);

    // 1. Buyer Dashboard verification
    await test("Buyer dashboard shows active released course, revoked refunded course, purchase history, and isolates Buyer B", async () => {
      const noAuth = await fetch(`${baseUrl}/api/academy/dashboard/buyer`);
      assert.equal(noAuth.status, 401);

      const resA = await fetch(`${baseUrl}/api/academy/dashboard/buyer`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(resA.status, 200);
      const dA = await resA.json();
      assert.equal(dA.summary.activeCourses, 1);
      assert.equal(dA.summary.revokedCourses, 1);
      assert.equal(dA.summary.totalOrders, 2);
      assert.equal(dA.summary.fundedOrders, 1);
      assert.equal(dA.summary.refundedOrders, 1);
      assert.equal(dA.courses.length, 2);

      const resB = await fetch(`${baseUrl}/api/academy/dashboard/buyer`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal(resB.status, 200);
      const dB = await resB.json();
      assert.equal(dB.summary.totalOrders, 0);
      assert.equal(dB.courses.length, 0);
    });

    // 2. Instructor Dashboard verification
    await test("Instructor dashboard enforces approved status, isolates instructors, counts distinct active students, and hides buyer PII", async () => {
      const buyerAttempt = await fetch(`${baseUrl}/api/academy/dashboard/instructor`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(buyerAttempt.status, 403);

      const suspAttempt = await fetch(`${baseUrl}/api/academy/dashboard/instructor`, {
        headers: { Authorization: `Bearer ${instSusp.token}` },
      });
      assert.equal(suspAttempt.status, 403);

      const resA = await fetch(`${baseUrl}/api/academy/dashboard/instructor`, {
        headers: { Authorization: `Bearer ${instA.token}` },
      });
      assert.equal(resA.status, 200);
      const dA = await resA.json();
      assert.equal(dA.overview.totalCourses, 3);
      assert.equal(dA.overview.approvedCourses, 2);
      assert.equal(dA.overview.draftCourses, 1);
      assert.equal(dA.enrollmentStatsSupported, true);
      assert.equal(dA.enrollmentSummary.activeStudents, 1);
      assert.equal(dA.enrollmentSummary.revokedEnrollments, 1);
      assert.equal(dA.enrollmentSummary.totalFundedPurchases, 1);
      assert.equal(dA.enrollmentSummary.refundedPurchases, 1);
      assert.ok(!JSON.stringify(dA).includes(`p7_buyera_${suffix}`), "Must not expose buyer email");

      const resB = await fetch(`${baseUrl}/api/academy/dashboard/instructor`, {
        headers: { Authorization: `Bearer ${instB.token}` },
      });
      assert.equal(resB.status, 200);
      const dB = await resB.json();
      assert.equal(dB.overview.totalCourses, 1);
      assert.equal(dB.enrollmentSummary.activeStudents, 0);
    });

    // 3. Admin Dashboard & Entitlements verification
    await test("Admin dashboard enforces requireAdmin and returns authoritative statistics and read-only escrow summary", async () => {
      const noAuth = await fetch(`${baseUrl}/api/academy/admin/dashboard`);
      assert.equal(noAuth.status, 401);

      const nonAdmin = await fetch(`${baseUrl}/api/academy/admin/dashboard`, {
        headers: { Authorization: `Bearer ${instA.token}` },
      });
      assert.equal(nonAdmin.status, 403);

      const res = await fetch(`${baseUrl}/api/academy/admin/dashboard`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(res.status, 200);
      const d = await res.json();
      assert.equal(d.success, true);
      assert.ok(d.statistics.approvedInstructors >= 2);
      assert.ok(d.statistics.suspendedInstructors >= 1);
      assert.ok(d.statistics.approvedCourses >= 3);
      assert.ok(d.statistics.activeEntitlements >= 1);
      assert.ok(d.statistics.revokedEntitlements >= 1);
      assert.equal(d.escrowSummary.readOnly, true);

      const entRes = await fetch(`${baseUrl}/api/academy/admin/entitlements?courseId=${courseA1}`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(entRes.status, 200);
      const entData = await entRes.json();
      assert.equal(entData.entitlements.length, 1);
      assert.equal(entData.entitlements[0].status, "active");
    });
  } finally {
    if (createdEscrowOrderIds.length > 0) {
      const eoPlaceholders = createdEscrowOrderIds.map(() => "?").join(",");
      await pool.query(`DELETE FROM academy_entitlement_outbox WHERE escrow_order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
      await pool.query(`DELETE FROM academy_course_entitlements WHERE escrow_order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
      await pool.query(`DELETE FROM academy_course_orders WHERE escrow_order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
      await pool.query(`DELETE FROM notifications WHERE order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
      await pool.query(`DELETE FROM escrow_messages WHERE order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
      await pool.query(`DELETE FROM escrow_orders WHERE id IN (${eoPlaceholders})`, createdEscrowOrderIds);
    }
    if (createdUserIds.length > 0) {
      const uPlaceholders = createdUserIds.map(() => "?").join(",");
      await pool.query(`UPDATE academy_courses SET approved_version_id = NULL WHERE instructor_id IN (${uPlaceholders})`, createdUserIds);
      await pool.query(
        `DELETE acv FROM academy_course_versions acv
         JOIN academy_courses ac ON acv.course_id = ac.id
         WHERE ac.instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(`DELETE FROM academy_courses WHERE instructor_id IN (${uPlaceholders})`, createdUserIds);
      await pool.query(
        `DELETE FROM academy_audit_logs WHERE actor_id IN (${uPlaceholders}) OR target_user_id IN (${uPlaceholders})`,
        [...createdUserIds, ...createdUserIds]
      );
      await pool.query(`DELETE FROM instructor_profiles WHERE user_id IN (${uPlaceholders})`, createdUserIds);
      await pool.query(`DELETE FROM instructor_applications WHERE user_id IN (${uPlaceholders})`, createdUserIds);
      await pool.query(`DELETE FROM users WHERE id IN (${uPlaceholders})`, createdUserIds);
    }
    server.close();
    await pool.end();
  }

  console.log(`\nPhase 7 Dashboards Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 7 verification runner crashed:", err);
  process.exit(1);
});
