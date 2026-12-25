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
     VALUES (?, ?, ?, '+251911000010', ?, ?, 0, ?)`,
    [firstName, lastName, email, hash, initialBalance, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

async function createApprovedInstructor(userId: number, adminId: number, fullName: string) {
  const [appRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_applications (
      user_id, full_name, headline, biography, expertise_categories_json,
      ownership_declared, declared_at, status, reviewed_by, reviewed_at
    ) VALUES (?, ?, 'Security Test Instructor', 'Phase 10A test instructor.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, fullName, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
     VALUES (?, ?, 'approved', ?, NOW())`,
    [userId, appRes.insertId, adminId]
  );
}

async function createActiveCourse(
  instructorId: number,
  adminId: number,
  title: string,
  slug: string,
  price: number
) {
  const [cRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO academy_courses (
      instructor_id, title, slug, category, short_description, summary,
      learning_objectives_json, level, language, duration, artwork_variant,
      price, ownership_declared, declared_at, status, current_version
    ) VALUES (
      ?, ?, ?, 'Web Development',
      'Phase 10A security hardening test course.',
      'Security verification summary.',
      '["Verify ownership validation"]',
      'Beginner', 'English', '2 Weeks', 'web',
      ?, TRUE, NOW(), 'active', 1
    )`,
    [instructorId, title, slug, price]
  );
  const courseId = cRes.insertId;
  const [vRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO academy_course_versions (
      course_id, version_number, update_type, change_summary, title, category,
      short_description, summary, learning_objectives_json, level, language,
      duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
      submitted_by, submitted_at, reviewed_by, reviewed_at
    ) VALUES (
      ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
      'Phase 10A desc.', 'Phase 10A summary.', '["Verify ownership"]',
      'Beginner', 'English', '2 Weeks', 'web', ?, '[]',
      'approved', ?, NOW(), ?, NOW()
    )`,
    [courseId, title, price, instructorId, adminId]
  );
  await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
    vRes.insertId,
    courseId,
  ]);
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
    const admin = await createTestUser("Admin", "10A", `p10a_admin_${suffix}@test.local`, "admin", 0);
    const instructor = await createTestUser("Inst", "10A", `p10a_inst_${suffix}@test.local`, "user", 0);
    const buyerA = await createTestUser("BuyerA", "10A", `p10a_ba_${suffix}@test.local`, "user", 5000);
    const buyerB = await createTestUser("BuyerB", "10A", `p10a_bb_${suffix}@test.local`, "user", 5000);
    const rlUserA = await createTestUser("RateA", "10A", `p10a_rla_${suffix}@test.local`, "user", 0);
    const rlUserB = await createTestUser("RateB", "10A", `p10a_rlb_${suffix}@test.local`, "user", 0);
    createdUserIds.push(admin.id, instructor.id, buyerA.id, buyerB.id, rlUserA.id, rlUserB.id);

    await createApprovedInstructor(instructor.id, admin.id, "Inst 10A");

    const course1Id = await createActiveCourse(instructor.id, admin.id, `P10A C1 ${suffix}`, `p10a-c1-${suffix}`, 1000);
    const course2Id = await createActiveCourse(instructor.id, admin.id, `P10A C2 ${suffix}`, `p10a-c2-${suffix}`, 1000);

    // Purchase course1 as buyerA -> valid Academy order
    const buyRes = await fetch(`${baseUrl}/api/academy/courses/${course1Id}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${buyerA.token}` },
    });
    assert.equal(buyRes.status, 201);
    const validOrderId = (await buyRes.json()).escrowOrderId as number;
    createdEscrowOrderIds.push(validOrderId);

    // Insert a non-Academy social-media escrow order for A-MED-01 test
    const [smRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO escrow_orders (
        channel_id, channel_name, platform, listing_type, buyer_id, buyer_name,
        seller_id, seller_name, amount, status
      ) VALUES (?, 'Social Channel', 'TELEGRAM', 'social-media', ?, 'BuyerA', ?, 'Inst', 500, 'processing')`,
      [course1Id, buyerA.id, instructor.id]
    );
    const nonAcademyOrderId = smRes.insertId;
    createdEscrowOrderIds.push(nonAcademyOrderId);

    // 1. A-MED-01: Access investigation strict ownership validation
    await test("A-MED-01: valid Academy order accepted; non-Academy, wrong-course, wrong-buyer, and missing orders rejected without creating rows", async () => {
      const [beforeRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM academy_access_investigations WHERE reported_buyer_id IN (?, ?)",
        [buyerA.id, buyerB.id]
      );
      const beforeCount = Number(beforeRows[0].cnt);

      // Non-Academy order -> 400
      const nonAcad = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({
          buyerId: buyerA.id,
          courseId: course1Id,
          orderId: nonAcademyOrderId,
          issueSummary: "Should reject social-media order.",
        }),
      });
      assert.equal(nonAcad.status, 400);

      // Wrong course -> 409
      const wrongCourse = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({
          buyerId: buyerA.id,
          courseId: course2Id,
          orderId: validOrderId,
          issueSummary: "Should reject wrong course ID.",
        }),
      });
      assert.equal(wrongCourse.status, 409);

      // Wrong buyer -> 409
      const wrongBuyer = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({
          buyerId: buyerB.id,
          courseId: course1Id,
          orderId: validOrderId,
          issueSummary: "Should reject mismatched buyer ID.",
        }),
      });
      assert.equal(wrongBuyer.status, 409);

      // Nonexistent order -> 404
      const missingOrder = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({
          buyerId: buyerA.id,
          courseId: course1Id,
          orderId: 999999999,
          issueSummary: "Should reject nonexistent order.",
        }),
      });
      assert.equal(missingOrder.status, 404);

      // Unauthorized user -> 403
      const unauth = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${buyerA.token}` },
        body: JSON.stringify({
          buyerId: buyerA.id,
          courseId: course1Id,
          orderId: validOrderId,
          issueSummary: "Unauthorized attempt.",
        }),
      });
      assert.equal(unauth.status, 403);

      // Confirm zero invalid rows were created
      const [afterInvalidRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM academy_access_investigations WHERE reported_buyer_id IN (?, ?)",
        [buyerA.id, buyerB.id]
      );
      assert.equal(Number(afterInvalidRows[0].cnt), beforeCount);

      // Valid matching Academy order -> 201
      const validRes = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({
          buyerId: buyerA.id,
          courseId: course1Id,
          orderId: validOrderId,
          issueSummary: "Valid Academy order investigation test.",
        }),
      });
      assert.equal(validRes.status, 201);
      const validData = await validRes.json();
      assert.equal(validData.investigation.diagnosisDetails.matchedOrder.listingType, "academy-course");
      assert.equal(validData.investigation.diagnosisDetails.matchedOrder.platform, "ACADEMY");
      assert.equal(validData.investigation.diagnosisDetails.repairExecuted, false);
    });

    // 2. A-LOW-01: Strict ID validation & missing instructor profile 404
    await test("A-LOW-01: malformed IDs return 400 and missing instructor profile returns 404", async () => {
      for (const badId of ["12abc", "-1", "0", "1.5"]) {
        const postBad = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
          body: JSON.stringify({
            buyerId: buyerA.id,
            courseId: course1Id,
            orderId: badId,
            issueSummary: "Malformed orderId check.",
          }),
        });
        assert.equal(postBad.status, 400, `Expected 400 for orderId=${badId}`);
      }

      const badGetCourse = await fetch(
        `${baseUrl}/api/academy/admin/access-investigations?courseId=12abc`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(badGetCourse.status, 400);

      const badGetBuyer = await fetch(
        `${baseUrl}/api/academy/admin/access-investigations?buyerId=-5`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(badGetBuyer.status, 400);

      const badGetStatus = await fetch(
        `${baseUrl}/api/academy/admin/access-investigations?status=invalid_status`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(badGetStatus.status, 400);

      const badRepId = await fetch(
        `${baseUrl}/api/academy/admin/instructors/9abc/report`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(badRepId.status, 400);

      // Existing user who is NOT an instructor -> 404
      const nonInstRep = await fetch(
        `${baseUrl}/api/academy/admin/instructors/${buyerA.id}/report`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(nonInstRep.status, 404);

      // Nonexistent user -> 404
      const missingInstRep = await fetch(
        `${baseUrl}/api/academy/admin/instructors/999999999/report`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(missingInstRep.status, 404);

      // Valid existing instructor -> 200
      const okInstRep = await fetch(
        `${baseUrl}/api/academy/admin/instructors/${instructor.id}/report`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(okInstRep.status, 200);
    });

    // 3. A-MED-02: Route-specific rate limiting & per-user isolation
    await test("A-MED-02: purchase, download, and progress routes enforce isolated per-user HTTP 429 rate limits", async () => {
      // Purchase limiter: 20 / 15m per user
      let lastStatus = 0;
      for (let i = 0; i < 21; i++) {
        const r = await fetch(`${baseUrl}/api/academy/courses/999999/purchase`, {
          method: "POST",
          headers: { Authorization: `Bearer ${rlUserA.token}` },
        });
        lastStatus = r.status;
      }
      assert.equal(lastStatus, 429, "Expected 429 on 21st purchase request for rlUserA");

      // rlUserB must NOT be blocked by rlUserA's limit
      const userBPurchase = await fetch(`${baseUrl}/api/academy/courses/999999/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${rlUserB.token}` },
      });
      assert.notEqual(userBPurchase.status, 429);

      // Download limiter: 30 / 1m per user
      let dlLastStatus = 0;
      for (let i = 0; i < 31; i++) {
        const r = await fetch(`${baseUrl}/api/academy/learn/${course1Id}/resources/999999/download`, {
          headers: { Authorization: `Bearer ${rlUserA.token}` },
        });
        dlLastStatus = r.status;
      }
      assert.equal(dlLastStatus, 429, "Expected 429 on 31st download request for rlUserA");

      const userBDl = await fetch(`${baseUrl}/api/academy/learn/${course1Id}/resources/999999/download`, {
        headers: { Authorization: `Bearer ${rlUserB.token}` },
      });
      assert.notEqual(userBDl.status, 429);

      // Progress limiter: 30 / 1m per user
      let progLastStatus = 0;
      for (let i = 0; i < 31; i++) {
        const r = await fetch(`${baseUrl}/api/academy/learn/${course1Id}/videos/999999/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${rlUserA.token}` },
          body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 10, watchedIntervals: [] }),
        });
        progLastStatus = r.status;
      }
      assert.equal(progLastStatus, 429, "Expected 429 on 31st progress update for rlUserA");

      const userBProg = await fetch(`${baseUrl}/api/academy/learn/${course1Id}/videos/999999/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${rlUserB.token}` },
        body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 10, watchedIntervals: [] }),
      });
      assert.notEqual(userBProg.status, 429);
    });
  } finally {
    if (createdUserIds.length > 0) {
      const uPlaceholders = createdUserIds.map(() => "?").join(",");
      await pool.query(`DELETE FROM academy_access_investigations WHERE reported_buyer_id IN (${uPlaceholders})`, createdUserIds);
    }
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

  console.log(`\nPhase 10A Security Corrections Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 10A verification runner crashed:", err);
  process.exit(1);
});
