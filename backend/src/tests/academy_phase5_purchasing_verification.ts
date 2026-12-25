import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { createApp } from "../app.js";
import { emitAcademyFundingConfirmedHook } from "../modules/academy/academyPurchase.service.js";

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
     VALUES (?, ?, ?, '+251911000005', ?, ?, 0, ?)`,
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
    ) VALUES (?, ?, 'Senior Educator', 'Phase 5 verification instructor biography.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, fullName, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
     VALUES (?, ?, 'approved', ?, NOW())`,
    [userId, appRes.insertId, adminId]
  );
}

async function createCourseFixture(params: {
  instructorId: number;
  adminId: number;
  title: string;
  slug: string;
  price: number;
  status: "draft" | "active" | "withdrawn";
  withApprovedVersion: boolean;
}) {
  const [cRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO academy_courses (
      instructor_id, title, slug, category, short_description, summary,
      learning_objectives_json, level, language, duration, artwork_variant,
      price, ownership_declared, declared_at, status, current_version
    ) VALUES (
      ?, ?, ?, 'Web Development',
      'Phase 5 marketplace and escrow integration course description.',
      'Learn full-stack architecture with verified escrow protection.',
      '["Build secure APIs","Verify escrow flows"]',
      'Intermediate', 'English', '6 Weeks', 'web',
      ?, TRUE, NOW(), ?, 1
    )`,
    [params.instructorId, params.title, params.slug, params.price, params.status]
  );
  const courseId = cRes.insertId;

  let versionId: number | null = null;
  if (params.withApprovedVersion) {
    const [vRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
        'Phase 5 marketplace and escrow integration course description.',
        'Learn full-stack architecture with verified escrow protection.',
        '["Build secure APIs","Verify escrow flows"]',
        'Intermediate', 'English', '6 Weeks', 'web', ?,
        '[{"phaseNumber":1,"title":"Foundations","shortDescription":"Core setup","iconKey":"globe","topics":[]}]',
        'approved', ?, NOW(), ?, NOW()
      )`,
      [courseId, params.title, params.price, params.instructorId, params.adminId]
    );
    versionId = vRes.insertId;
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      versionId,
      courseId,
    ]);
  }

  return { courseId, versionId };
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
    const admin = await createTestUser("Admin", "P5", `p5_admin_${suffix}@test.local`, "admin", 0);
    const instructor = await createTestUser("Inst", "P5", `p5_inst_${suffix}@test.local`, "user", 0);
    const buyerA = await createTestUser("BuyerA", "P5", `p5_buyera_${suffix}@test.local`, "user", 5000);
    const buyerB = await createTestUser("BuyerB", "P5", `p5_buyerb_${suffix}@test.local`, "user", 5000);
    const poorBuyer = await createTestUser("Poor", "P5", `p5_poor_${suffix}@test.local`, "user", 100);
    createdUserIds.push(admin.id, instructor.id, buyerA.id, buyerB.id, poorBuyer.id);

    await createApprovedInstructor(instructor.id, admin.id, "Inst P5");

    const activeCourse = await createCourseFixture({
      instructorId: instructor.id,
      adminId: admin.id,
      title: `Phase5 Active Course ${suffix}`,
      slug: `p5-active-${suffix}`,
      price: 1500,
      status: "active",
      withApprovedVersion: true,
    });
    const activeCourse2 = await createCourseFixture({
      instructorId: instructor.id,
      adminId: admin.id,
      title: `Phase5 Refundable Course ${suffix}`,
      slug: `p5-refund-${suffix}`,
      price: 1200,
      status: "active",
      withApprovedVersion: true,
    });
    const draftCourse = await createCourseFixture({
      instructorId: instructor.id,
      adminId: admin.id,
      title: `Phase5 Draft Course ${suffix}`,
      slug: `p5-draft-${suffix}`,
      price: 900,
      status: "draft",
      withApprovedVersion: false,
    });
    const withdrawnCourse = await createCourseFixture({
      instructorId: instructor.id,
      adminId: admin.id,
      title: `Phase5 Withdrawn Course ${suffix}`,
      slug: `p5-withdrawn-${suffix}`,
      price: 900,
      status: "withdrawn",
      withApprovedVersion: true,
    });

    // 1. Public catalogue visibility & exclusion
    await test("Approved active courses appear publicly; draft and withdrawn courses are excluded", async () => {
      const res = await fetch(`${baseUrl}/api/academy/courses`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      const slugs = new Set((data.courses as Array<{ slug: string }>).map((c) => c.slug));
      assert.ok(slugs.has(`p5-active-${suffix}`));
      assert.ok(!slugs.has(`p5-draft-${suffix}`));
      assert.ok(!slugs.has(`p5-withdrawn-${suffix}`));

      const detailRes = await fetch(`${baseUrl}/api/academy/courses/p5-active-${suffix}`);
      assert.equal(detailRes.status, 200);
      const detail = await detailRes.json();
      assert.equal(detail.course.price, 1500);

      const draftDetail = await fetch(`${baseUrl}/api/academy/courses/p5-draft-${suffix}`);
      assert.equal(draftDetail.status, 404);
    });

    // 2. Unauthenticated, unapproved/withdrawn, self-purchase, insufficient balance
    await test("Unauthenticated, unapproved/withdrawn, self-purchase, and insufficient balance purchases are rejected", async () => {
      const noAuth = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
      });
      assert.equal(noAuth.status, 401);

      const draftBuy = await fetch(`${baseUrl}/api/academy/courses/${draftCourse.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(draftBuy.status, 400);

      const withdrawnBuy = await fetch(`${baseUrl}/api/academy/courses/${withdrawnCourse.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(withdrawnBuy.status, 400);

      const selfBuy = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${instructor.token}` },
      });
      assert.equal(selfBuy.status, 400);

      const poorBuy = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${poorBuyer.token}` },
      });
      assert.equal(poorBuy.status, 400);
    });

    // 3. Successful purchase + price manipulation ignored + no premature entitlement
    let buyerAOrderId = 0;
    let buyerAAcademyOrderId = 0;
    await test("Course purchase ignores spoofed price/buyerId, locks exact approved price in escrow, and grants no premature entitlement", async () => {
      const res = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyerA.token}`,
          "Idempotency-Key": `idem-a-${suffix}`,
        },
        body: JSON.stringify({
          buyerId: buyerB.id,
          instructorId: poorBuyer.id,
          price: 1,
          status: "released",
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.alreadyExisted, false);
      assert.equal(data.purchase.buyerId, buyerA.id);
      assert.equal(data.purchase.instructorId, instructor.id);
      assert.equal(data.purchase.price, 1500);
      assert.equal(data.purchase.fundingState, "escrow_funded");
      assert.equal(data.purchase.entitlementSyncState, "granted");
      assert.equal(data.purchase.entitlementActive, true);

      buyerAOrderId = data.escrowOrderId;
      buyerAAcademyOrderId = data.purchase.id;
      createdEscrowOrderIds.push(buyerAOrderId);

      // Verify wallet balance & locked_balance
      const [uRows] = await pool.query<RowDataPacket[]>(
        "SELECT balance, locked_balance FROM users WHERE id = ?",
        [buyerA.id]
      );
      assert.equal(Number(uRows[0].balance), 3500);
      assert.equal(Number(uRows[0].locked_balance), 1500);

      // Verify escrow_orders row
      const [eoRows] = await pool.query<RowDataPacket[]>(
        "SELECT listing_type, amount, status, buyer_id, seller_id FROM escrow_orders WHERE id = ?",
        [buyerAOrderId]
      );
      assert.equal(eoRows[0].listing_type, "academy-course");
      assert.equal(Number(eoRows[0].amount), 1500);
      assert.equal(eoRows[0].status, "processing");
      assert.equal(Number(eoRows[0].buyer_id), buyerA.id);
      assert.equal(Number(eoRows[0].seller_id), instructor.id);
    });

    // 4. Idempotency replay & duplicate purchase prevention
    await test("Idempotent replay returns existing order without double-debit; new key duplicate returns 409", async () => {
      const replayRes = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyerA.token}`,
          "Idempotency-Key": `idem-a-${suffix}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(replayRes.status, 200);
      const replayData = await replayRes.json();
      assert.equal(replayData.alreadyExisted, true);
      assert.equal(replayData.escrowOrderId, buyerAOrderId);

      const dupRes = await fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyerA.token}`,
          "Idempotency-Key": `idem-a-second-${suffix}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(dupRes.status, 409);

      const [uRows] = await pool.query<RowDataPacket[]>(
        "SELECT balance, locked_balance FROM users WHERE id = ?",
        [buyerA.id]
      );
      assert.equal(Number(uRows[0].balance), 3500);
      assert.equal(Number(uRows[0].locked_balance), 1500);
    });

    // 5. Concurrent duplicate purchase requests
    await test("Concurrent duplicate purchase requests allow exactly 1 order and debit wallet once", async () => {
      const results = await Promise.all([
        fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
          method: "POST",
          headers: { Authorization: `Bearer ${buyerB.token}` },
        }),
        fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
          method: "POST",
          headers: { Authorization: `Bearer ${buyerB.token}` },
        }),
        fetch(`${baseUrl}/api/academy/courses/${activeCourse.courseId}/purchase`, {
          method: "POST",
          headers: { Authorization: `Bearer ${buyerB.token}` },
        }),
      ]);
      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [201, 409, 409]);

      for (const r of results) {
        if (r.status === 201) {
          const d = await r.json();
          createdEscrowOrderIds.push(d.escrowOrderId);
        }
      }

      const [uRows] = await pool.query<RowDataPacket[]>(
        "SELECT balance, locked_balance FROM users WHERE id = ?",
        [buyerB.id]
      );
      assert.equal(Number(uRows[0].balance), 3500);
      assert.equal(Number(uRows[0].locked_balance), 1500);
    });

    // 6. Buyer purchase history isolation
    await test("Buyer purchase history returns only authenticated buyer's own orders", async () => {
      const myRes = await fetch(`${baseUrl}/api/academy/purchases/my`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(myRes.status, 200);
      const myData = await myRes.json();
      assert.equal(myData.purchases.length, 1);
      assert.equal(myData.purchases[0].buyerId, buyerA.id);
      assert.equal(myData.purchases[0].escrowOrderId, buyerAOrderId);

      const poorRes = await fetch(`${baseUrl}/api/academy/purchases/my`, {
        headers: { Authorization: `Bearer ${poorBuyer.token}` },
      });
      assert.equal(poorRes.status, 200);
      const poorData = await poorRes.json();
      assert.equal(poorData.purchases.length, 0);
    });

    // 7. Escrow approval/release & cancellation/refund regression
    await test("Escrow approval releases funds to instructor and updates funding_state='released'; cancellation refunds buyer", async () => {
      const approveRes = await fetch(`${baseUrl}/api/escrow/orders/${buyerAOrderId}/action`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({ action: "approve", adminNotes: "Verified Phase 5 escrow release" }),
      });
      assert.equal(approveRes.status, 200);

      const [instRows] = await pool.query<RowDataPacket[]>(
        "SELECT balance FROM users WHERE id = ?",
        [instructor.id]
      );
      assert.equal(Number(instRows[0].balance), 1500);

      const [acoRows] = await pool.query<RowDataPacket[]>(
        "SELECT funding_state FROM academy_course_orders WHERE id = ?",
        [buyerAAcademyOrderId]
      );
      assert.equal(acoRows[0].funding_state, "released");

      // Create a second purchase and cancel/refund it
      const buy2Res = await fetch(`${baseUrl}/api/academy/courses/${activeCourse2.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(buy2Res.status, 201);
      const buy2Data = await buy2Res.json();
      createdEscrowOrderIds.push(buy2Data.escrowOrderId);

      const cancelRes = await fetch(`${baseUrl}/api/escrow/orders/${buy2Data.escrowOrderId}/action`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({ action: "cancel", adminNotes: "Refund test" }),
      });
      assert.equal(cancelRes.status, 200);

      const [buyerAfterRefund] = await pool.query<RowDataPacket[]>(
        "SELECT balance, locked_balance FROM users WHERE id = ?",
        [buyerA.id]
      );
      assert.equal(Number(buyerAfterRefund[0].balance), 3500);
      assert.equal(Number(buyerAfterRefund[0].locked_balance), 0);

      const [aco2Rows] = await pool.query<RowDataPacket[]>(
        "SELECT funding_state, entitlement_sync_state FROM academy_course_orders WHERE escrow_order_id = ?",
        [buy2Data.escrowOrderId]
      );
      assert.equal(aco2Rows[0].funding_state, "refunded");
      assert.equal(aco2Rows[0].entitlement_sync_state, "revoked");
    });

    // 8. Phase 6 integration hook idempotency
    await test("Phase 6 funding-confirmed hook is idempotent and creates no duplicate audit logs", async () => {
      const conn = await pool.getConnection();
      try {
        await emitAcademyFundingConfirmedHook(conn, {
          eventType: "academy.escrow.funding_confirmed",
          escrowOrderId: buyerAOrderId,
          academyCourseOrderId: buyerAAcademyOrderId,
          courseId: activeCourse.courseId,
          approvedVersionId: activeCourse.versionId!,
          buyerId: buyerA.id,
          instructorId: instructor.id,
          amount: 1500,
          fundingState: "escrow_funded",
          idempotencyKey: `escrow_funded_${buyerAOrderId}`,
        });
      } finally {
        conn.release();
      }

      const [auditRows] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM academy_audit_logs
         WHERE action = 'course_escrow_funding_confirmed'
           AND target_type = 'academy_course_order'
           AND target_id = ?`,
        [buyerAAcademyOrderId]
      );
      assert.equal(auditRows.length, 1);
    });

    // 9. Production gate check
    await test("Production purchasing gate returns 503 when NODE_ENV=production and ACADEMY_PURCHASING_ENABLED is not true", async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevEnabled = process.env.ACADEMY_PURCHASING_ENABLED;
      try {
        process.env.NODE_ENV = "production";
        delete process.env.ACADEMY_PURCHASING_ENABLED;

        const gatedRes = await fetch(`${baseUrl}/api/academy/courses/${activeCourse2.courseId}/purchase`, {
          method: "POST",
          headers: { Authorization: `Bearer ${buyerA.token}` },
        });
        assert.equal(gatedRes.status, 503);
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
        if (prevEnabled !== undefined) {
          process.env.ACADEMY_PURCHASING_ENABLED = prevEnabled;
        }
      }
    });
  } finally {
    if (createdEscrowOrderIds.length > 0) {
      const eoPlaceholders = createdEscrowOrderIds.map(() => "?").join(",");
      await pool.query(
        `DELETE FROM academy_entitlement_outbox WHERE escrow_order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
      await pool.query(
        `DELETE FROM academy_course_entitlements WHERE escrow_order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
      await pool.query(
        `DELETE FROM academy_course_orders WHERE escrow_order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
      await pool.query(
        `DELETE FROM notifications WHERE order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
      await pool.query(
        `DELETE FROM escrow_messages WHERE order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
      await pool.query(
        `DELETE FROM escrow_orders WHERE id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
    }
    if (createdUserIds.length > 0) {
      const uPlaceholders = createdUserIds.map(() => "?").join(",");
      await pool.query(
        `UPDATE academy_courses SET approved_version_id = NULL WHERE instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE acv FROM academy_course_versions acv
         JOIN academy_courses ac ON acv.course_id = ac.id
         WHERE ac.instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM academy_courses WHERE instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM academy_audit_logs WHERE actor_id IN (${uPlaceholders}) OR target_user_id IN (${uPlaceholders})`,
        [...createdUserIds, ...createdUserIds]
      );
      await pool.query(
        `DELETE FROM instructor_profiles WHERE user_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM instructor_applications WHERE user_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(`DELETE FROM users WHERE id IN (${uPlaceholders})`, createdUserIds);
    }
    server.close();
    await pool.end();
  }

  console.log(`\nPhase 5 Purchasing Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 5 verification runner crashed:", err);
  process.exit(1);
});
