import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { createApp } from "../app.js";
import {
  enqueueAcademyOutboxEvent,
  processOutboxEventInTx,
} from "../modules/academy/academyEntitlement.service.js";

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
     VALUES (?, ?, ?, '+251911000009', ?, ?, 0, ?)`,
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
    ) VALUES (?, ?, 'Senior Educator', 'Phase 9 escrow verification instructor.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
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
      'Phase 9 escrow delivery and settlement course.',
      'Full lifecycle integration verification.',
      '["Verify escrow settlement"]',
      'Intermediate', 'English', '4 Weeks', 'web',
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
      'Phase 9 escrow delivery and settlement course.', 'Full lifecycle integration verification.',
      '["Verify escrow settlement"]', 'Intermediate', 'English', '4 Weeks', 'web', ?,
      '[]', 'approved', ?, NOW(), ?, NOW()
    )`,
    [courseId, title, price, instructorId, adminId]
  );
  await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
    vRes.insertId,
    courseId,
  ]);
  return { courseId, versionId: vRes.insertId };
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
    const admin = await createTestUser("Admin", "P9", `p9_admin_${suffix}@test.local`, "admin", 0);
    const instructor = await createTestUser("Inst", "P9", `p9_inst_${suffix}@test.local`, "user", 0);
    const buyer = await createTestUser("Buyer", "P9", `p9_buyer_${suffix}@test.local`, "user", 6000);
    const buyer2 = await createTestUser("Buyer2", "P9", `p9_buyer2_${suffix}@test.local`, "user", 6000);
    createdUserIds.push(admin.id, instructor.id, buyer.id, buyer2.id);

    await createApprovedInstructor(instructor.id, admin.id, "Inst P9");

    const course1 = await createActiveCourse(instructor.id, admin.id, `P9 Settlement ${suffix}`, `p9-settle-${suffix}`, 1600);
    const course2 = await createActiveCourse(instructor.id, admin.id, `P9 Refund ${suffix}`, `p9-refund-${suffix}`, 1200);

    // 1. Purchase & immediate entitlement activation
    let order1Id = 0;
    let aco1Id = 0;
    await test("Academy purchase creates escrow order, locks funds, and activates entitlement immediately", async () => {
      const selfRes = await fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${instructor.token}` },
      });
      assert.equal(selfRes.status, 400);

      const res = await fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/purchase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyer.token}`,
        },
        body: JSON.stringify({ price: 1, buyerId: buyer2.id }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      order1Id = data.escrowOrderId;
      aco1Id = data.purchase.id;
      createdEscrowOrderIds.push(order1Id);

      assert.equal(data.purchase.price, 1600);
      assert.equal(data.purchase.buyerId, buyer.id);
      assert.equal(data.purchase.entitlementActive, true);

      const dupRes = await fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyer.token}` },
      });
      assert.equal(dupRes.status, 409);
    });

    // 2. Full Academy delivery confirmation & admin closure lifecycle (with 0% video progress)
    await test("Delivery confirmation enforces strict buyer/seller/admin roles, ignores video progress, settles once, and retains access", async () => {
      // Admin cannot close before both confirmations
      const earlyClose = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(earlyClose.status, 400);

      // Buyer cannot confirm as seller
      const spoofSeller = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${buyer.token}` },
        body: JSON.stringify({ role: "seller" }),
      });
      assert.equal(spoofSeller.status, 403);

      // Instructor cannot confirm as buyer
      const spoofBuyer = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${instructor.token}` },
        body: JSON.stringify({ role: "buyer" }),
      });
      assert.equal(spoofBuyer.status, 403);

      // Buyer confirms delivery (0% video progress allowed)
      const buyerConfirm = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${buyer.token}` },
        body: JSON.stringify({ role: "buyer" }),
      });
      assert.equal(buyerConfirm.status, 200);

      // Still cannot close with only buyer confirmation
      const midClose = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(midClose.status, 400);

      // Instructor confirms delivery
      const sellerConfirm = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${instructor.token}` },
        body: JSON.stringify({ role: "seller" }),
      });
      assert.equal(sellerConfirm.status, 200);

      // Instructor cannot close own order
      const instClose = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${instructor.token}` },
      });
      assert.equal(instClose.status, 403);

      // Verify tailored Academy confirmation message was logged
      const [msgRows] = await pool.query<RowDataPacket[]>(
        "SELECT message FROM escrow_messages WHERE order_id = ? AND message LIKE '%Academy course materials%'",
        [order1Id]
      );
      assert.ok(msgRows.length >= 1);

      // Admin closes order -> releases 1600 ETB to instructor, retains buyer entitlement
      const closeRes = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(closeRes.status, 200);

      // Double close rejected
      const closeAgain = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/close`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(closeAgain.status, 400);

      // Messaging blocked on closed order
      const msgClosed = await fetch(`${baseUrl}/api/escrow/orders/${order1Id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${buyer.token}` },
        body: JSON.stringify({ message: "Trying to reopen" }),
      });
      assert.equal(msgClosed.status, 400);

      // Verify settlement balances & retained entitlement
      const [instBal] = await pool.query<RowDataPacket[]>("SELECT balance FROM users WHERE id = ?", [instructor.id]);
      assert.equal(Number(instBal[0].balance), 1600);

      const [buyerBal] = await pool.query<RowDataPacket[]>("SELECT balance, locked_balance FROM users WHERE id = ?", [buyer.id]);
      assert.equal(Number(buyerBal[0].balance), 4400);
      assert.equal(Number(buyerBal[0].locked_balance), 0);

      const [accRes] = await Promise.all([
        fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/access`, {
          headers: { Authorization: `Bearer ${buyer.token}` },
        }),
      ]);
      const accData = await accRes.json();
      assert.equal(accData.hasAccess, true);
      assert.equal(accData.status, "active");
    });

    // 3. Disputes & Refund consistency
    await test("Opening a dispute preserves access and funds; confirmed refund revokes entitlement and blocks replay", async () => {
      const buy2 = await fetch(`${baseUrl}/api/academy/courses/${course2.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyer.token}` },
      });
      assert.equal(buy2.status, 201);
      const buy2Data = await buy2.json();
      const order2Id = buy2Data.escrowOrderId;
      const aco2Id = buy2Data.purchase.id;
      createdEscrowOrderIds.push(order2Id);

      // Open dispute
      const dispRes = await fetch(`${baseUrl}/api/disputes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${buyer.token}` },
        body: JSON.stringify({
          orderId: order2Id,
          category: "other",
          description: "Testing Phase 9 Academy dispute isolation and access retention.",
        }),
      });
      assert.ok(dispRes.status === 201 || dispRes.status === 200);

      // Access & locked funds preserved after opening dispute
      const accDuring = await (
        await fetch(`${baseUrl}/api/academy/courses/${course2.courseId}/access`, {
          headers: { Authorization: `Bearer ${buyer.token}` },
        })
      ).json();
      assert.equal(accDuring.hasAccess, true);

      const [eoDuring] = await pool.query<RowDataPacket[]>("SELECT status FROM escrow_orders WHERE id = ?", [order2Id]);
      assert.equal(eoDuring[0].status, "processing");

      // Instructor cannot refund or cancel
      const unauthCancel = await fetch(`${baseUrl}/api/escrow/orders/${order2Id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${instructor.token}` },
        body: JSON.stringify({ action: "cancel" }),
      });
      assert.equal(unauthCancel.status, 403);

      // Authorized admin refund
      const cancelRes = await fetch(`${baseUrl}/api/escrow/orders/${order2Id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ action: "cancel", adminNotes: "Confirmed refund P9" }),
      });
      assert.equal(cancelRes.status, 200);

      // Duplicate refund rejected
      const cancelDup = await fetch(`${baseUrl}/api/escrow/orders/${order2Id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ action: "cancel" }),
      });
      assert.equal(cancelDup.status, 400);

      // Buyer wallet refunded (4400 + 0 locked)
      const [buyerAfter] = await pool.query<RowDataPacket[]>("SELECT balance, locked_balance FROM users WHERE id = ?", [buyer.id]);
      assert.equal(Number(buyerAfter[0].balance), 4400);
      assert.equal(Number(buyerAfter[0].locked_balance), 0);

      // Entitlement revoked
      const accAfter = await (
        await fetch(`${baseUrl}/api/academy/courses/${course2.courseId}/access`, {
          headers: { Authorization: `Bearer ${buyer.token}` },
        })
      ).json();
      assert.equal(accAfter.hasAccess, false);
      assert.equal(accAfter.status, "revoked_refund");

      // Replay funding_confirmed cannot reactivate
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const outboxId = await enqueueAcademyOutboxEvent(conn, {
          eventKey: `p9_replay_${order2Id}`,
          eventType: "funding_confirmed",
          academyCourseOrderId: aco2Id,
          escrowOrderId: order2Id,
          payload: { replay: true },
        });
        if (outboxId) {
          const outRes = await processOutboxEventInTx(conn, outboxId);
          assert.equal(outRes.status, "deferred_refunded");
        }
        await conn.commit();
      } finally {
        conn.release();
      }
    });

    // 4. Instructor course withdrawal blocks new purchases but preserves existing buyer access
    await test("Course withdrawal stops new purchases while preserving existing buyer access and version", async () => {
      const withdrawRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1.courseId}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${instructor.token}` },
        body: JSON.stringify({ reason: "Retiring course from new sales." }),
      });
      assert.equal(withdrawRes.status, 200);

      const blockedBuy = await fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyer2.token}` },
      });
      assert.equal(blockedBuy.status, 400);

      const existingAccess = await (
        await fetch(`${baseUrl}/api/academy/courses/${course1.courseId}/access`, {
          headers: { Authorization: `Bearer ${buyer.token}` },
        })
      ).json();
      assert.equal(existingAccess.hasAccess, true);
      assert.equal(existingAccess.status, "active");

      const [acoRows] = await pool.query<RowDataPacket[]>(
        "SELECT approved_version_id FROM academy_course_orders WHERE id = ?",
        [aco1Id]
      );
      assert.equal(Number(acoRows[0].approved_version_id), course1.versionId);
    });
  } finally {
    if (createdEscrowOrderIds.length > 0) {
      const eoPlaceholders = createdEscrowOrderIds.map(() => "?").join(",");
      await pool.query(`DELETE FROM disputes WHERE order_id IN (${eoPlaceholders})`, createdEscrowOrderIds);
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

  console.log(`\nPhase 9 Escrow & Settlement Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 9 verification runner crashed:", err);
  process.exit(1);
});
