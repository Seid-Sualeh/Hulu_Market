import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { createApp } from "../app.js";
import { getStorageAdapter } from "../shared/storage/storage.service.js";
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
     VALUES (?, ?, ?, '+251911000006', ?, ?, 0, ?)`,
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
    ) VALUES (?, ?, 'Senior Educator', 'Phase 6 verification instructor biography.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, fullName, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
     VALUES (?, ?, 'approved', ?, NOW())`,
    [userId, appRes.insertId, adminId]
  );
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
  const createdStorageKeys: string[] = [];
  const storage = getStorageAdapter();

  try {
    const admin = await createTestUser("Admin", "P6", `p6_admin_${suffix}@test.local`, "admin", 0);
    const instructor = await createTestUser("Inst", "P6", `p6_inst_${suffix}@test.local`, "user", 0);
    const buyerA = await createTestUser("BuyerA", "P6", `p6_buyera_${suffix}@test.local`, "user", 8000);
    const buyerB = await createTestUser("BuyerB", "P6", `p6_buyerb_${suffix}@test.local`, "user", 8000);
    createdUserIds.push(admin.id, instructor.id, buyerA.id, buyerB.id);

    await createApprovedInstructor(instructor.id, admin.id, "Inst P6");

    // Upload real private PDF fixtures via PrivateStorageAdapter
    const pdfV1Buffer = Buffer.from("%PDF-1.4\n%Phase 6 V1 Notes\n%%EOF\n", "utf8");
    const pdfDraftBuffer = Buffer.from("%PDF-1.4\n%Unapproved Draft Notes\n%%EOF\n", "utf8");
    const putV1 = await storage.putObject(pdfV1Buffer, "pdf");
    const putDraft = await storage.putObject(pdfDraftBuffer, "pdf");
    createdStorageKeys.push(putV1.storageKey, putDraft.storageKey);

    // Create Course A + Phase + Topic + Video + Approved Resource + Unapproved Draft Resource
    const [cARes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_courses (
        instructor_id, title, slug, category, short_description, summary,
        learning_objectives_json, level, language, duration, artwork_variant,
        price, ownership_declared, declared_at, status, current_version
      ) VALUES (
        ?, ?, ?, 'Web Development',
        'Phase 6 entitlement and secure learning access course.',
        'Learn secure architecture with verified entitlement enforcement.',
        '["Verify entitlements","Protect private PDFs"]',
        'Intermediate', 'English', '6 Weeks', 'web',
        1400, TRUE, NOW(), 'active', 1
      )`,
      [instructor.id, `Phase6 Course A ${suffix}`, `p6-course-a-${suffix}`]
    );
    const courseAId = cARes.insertId;

    const [pRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_phases (course_id, phase_number, title, short_description, icon_key)
       VALUES (?, 1, 'Security Foundations', 'Core access control', 'globe')`,
      [courseAId]
    );
    const [tRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_topics (course_id, phase_id, topic_number, title, description)
       VALUES (?, ?, 1, 'Entitlement Enforcement', 'Topic overview')`,
      [courseAId, pRes.insertId]
    );

    const [rApprovedRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_learning_resources (
        course_id, topic_id, instructor_id, title, original_filename,
        file_format, mime_type, file_size_bytes, storage_key, checksum_sha256
      ) VALUES (?, ?, ?, 'V1 Study Guide', 'v1-guide.pdf', 'pdf', 'application/pdf', ?, ?, ?)`,
      [courseAId, tRes.insertId, instructor.id, putV1.bytesWritten, putV1.storageKey, putV1.checksumSha256]
    );
    const approvedResourceId = rApprovedRes.insertId;

    const [rDraftRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_learning_resources (
        course_id, topic_id, instructor_id, title, original_filename,
        file_format, mime_type, file_size_bytes, storage_key, checksum_sha256
      ) VALUES (?, ?, ?, 'Unapproved Draft Guide', 'draft-guide.pdf', 'pdf', 'application/pdf', ?, ?, ?)`,
      [courseAId, tRes.insertId, instructor.id, putDraft.bytesWritten, putDraft.storageKey, putDraft.checksumSha256]
    );
    const draftResourceId = rDraftRes.insertId;

    const snapshotV1 = [
      {
        id: pRes.insertId,
        phaseNumber: 1,
        title: "Security Foundations",
        shortDescription: "Core access control",
        iconKey: "globe",
        topics: [
          {
            id: tRes.insertId,
            topicNumber: 1,
            title: "Entitlement Enforcement",
            description: "Topic overview",
            videos: [
              {
                id: 101,
                videoNumber: 1,
                title: "Intro to Entitlements",
                description: "Lesson 1",
                youtubeVideoId: "dQw4w9WgXcQ",
                url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              },
            ],
            resources: [
              {
                id: approvedResourceId,
                title: "V1 Study Guide",
                originalFilename: "v1-guide.pdf",
                fileFormat: "pdf",
                fileSizeBytes: putV1.bytesWritten,
                storageKey: putV1.storageKey,
              },
            ],
          },
        ],
      },
    ];

    const [v1Res] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
        'Phase 6 entitlement and secure learning access course.',
        'Learn secure architecture with verified entitlement enforcement.',
        '["Verify entitlements","Protect private PDFs"]',
        'Intermediate', 'English', '6 Weeks', 'web', 1400, ?,
        'approved', ?, NOW(), ?, NOW()
      )`,
      [courseAId, `Phase6 Course A ${suffix}`, JSON.stringify(snapshotV1), instructor.id, admin.id]
    );
    const v1Id = v1Res.insertId;
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      v1Id,
      courseAId,
    ]);

    // Course B (refundable test course + cross-course IDOR check)
    const [cBRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_courses (
        instructor_id, title, slug, category, short_description, summary,
        learning_objectives_json, level, language, duration, artwork_variant,
        price, ownership_declared, declared_at, status, current_version
      ) VALUES (
        ?, ?, ?, 'Web Development',
        'Phase 6 Course B for refund and cross-course isolation.',
        'Course B summary.',
        '["Verify refund revocation"]',
        'Beginner', 'English', '3 Weeks', 'web',
        1000, TRUE, NOW(), 'active', 1
      )`,
      [instructor.id, `Phase6 Course B ${suffix}`, `p6-course-b-${suffix}`]
    );
    const courseBId = cBRes.insertId;
    const [vBRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
        'Course B short desc.', 'Course B summary.', '["Verify refund revocation"]',
        'Beginner', 'English', '3 Weeks', 'web', 1000, '[]',
        'approved', ?, NOW(), ?, NOW()
      )`,
      [courseBId, `Phase6 Course B ${suffix}`, instructor.id, admin.id]
    );
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      vBRes.insertId,
      courseBId,
    ]);

    // 1. Purchase Course A -> creates entitlement immediately; Buyer B remains unentitled
    let orderAId = 0;
    let acoAId = 0;
    await test("Confirmed funding creates exactly one entitlement; unauthenticated and unentitled access are rejected", async () => {
      const noAuthLearn = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`);
      assert.equal(noAuthLearn.status, 401);

      const unentitledLearn = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal(unentitledLearn.status, 403);

      const buyRes = await fetch(`${baseUrl}/api/academy/courses/${courseAId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(buyRes.status, 201);
      const buyData = await buyRes.json();
      orderAId = buyData.escrowOrderId;
      acoAId = buyData.purchase.id;
      createdEscrowOrderIds.push(orderAId);

      assert.equal(buyData.purchase.entitlementSyncState, "granted");
      assert.equal(buyData.purchase.entitlementActive, true);

      const accRes = await fetch(`${baseUrl}/api/academy/courses/${courseAId}/access`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(accRes.status, 200);
      const accData = await accRes.json();
      assert.equal(accData.hasAccess, true);
      assert.equal(accData.status, "active");
    });

    // 2. Authorized learning, YouTube lesson, private resource download, & zero storageKey leakage
    await test("Entitled buyer accesses curriculum, YouTube lesson, and private PDF without storageKey exposure; IDOR blocked", async () => {
      const learnRes = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(learnRes.status, 200);
      const learnData = await learnRes.json();
      const rawJson = JSON.stringify(learnData);
      assert.ok(!rawJson.includes(putV1.storageKey), "storageKey must never be exposed in JSON");
      assert.equal(learnData.course.phases[0].topics[0].learningResources[0].id, approvedResourceId);

      const videoRes = await fetch(
        `${baseUrl}/api/academy/learn/p6-course-a-${suffix}/phases/1/topics/1/videos/1`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(videoRes.status, 200);
      const videoData = await videoRes.json();
      assert.equal(videoData.lesson.video.youtubeVideoId, "dQw4w9WgXcQ");

      // Download approved resource
      const dlRes = await fetch(
        `${baseUrl}/api/academy/learn/${courseAId}/resources/${approvedResourceId}/download`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(dlRes.status, 200);
      assert.equal(dlRes.headers.get("x-content-type-options"), "nosniff");
      assert.ok((dlRes.headers.get("content-disposition") || "").includes("v1-guide.pdf"));
      const downloaded = Buffer.from(await dlRes.arrayBuffer());
      assert.equal(downloaded.toString("utf8"), pdfV1Buffer.toString("utf8"));

      // Buyer B cannot download
      const dlForbidden = await fetch(
        `${baseUrl}/api/academy/learn/${courseAId}/resources/${approvedResourceId}/download`,
        { headers: { Authorization: `Bearer ${buyerB.token}` } }
      );
      assert.equal(dlForbidden.status, 403);

      // Unapproved draft resource rejected (403)
      const dlDraft = await fetch(
        `${baseUrl}/api/academy/learn/${courseAId}/resources/${draftResourceId}/download`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(dlDraft.status, 403);

      // Cross-course resource ID rejected
      const dlCross = await fetch(
        `${baseUrl}/api/academy/learn/${courseBId}/resources/${approvedResourceId}/download`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(dlCross.status, 403);

      // Invalid IDs rejected (400)
      const dlInvalid = await fetch(
        `${baseUrl}/api/academy/learn/abc/resources/xyz/download`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(dlInvalid.status, 400);
    });

    // 3. Lifetime access across approved course updates & course withdrawal
    await test("Existing buyer access survives pending and rejected updates, then receives approval without repaying", async () => {
      const snapshotV2 = [
        {
          ...snapshotV1[0],
          title: "Security Foundations V2",
        },
      ];
      const draftRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${courseAId}/update-draft`,
        { method: "POST", headers: { Authorization: `Bearer ${instructor.token}` } }
      );
      assert.equal(draftRes.status, 201);
      const draftData = await draftRes.json();
      const updateVersionId = Number(draftData.version.id);
      const resourceDelete = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${courseAId}/resources/${approvedResourceId}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${instructor.token}` } }
      );
      assert.equal(resourceDelete.status, 200);
      const [archivedResourceRows] = await pool.query<RowDataPacket[]>(
        "SELECT is_archived, storage_key FROM academy_learning_resources WHERE id = ?",
        [approvedResourceId]
      );
      assert.equal(Boolean(archivedResourceRows[0].is_archived), true);
      assert.deepEqual(
        await storage.getObject(String(archivedResourceRows[0].storage_key)),
        pdfV1Buffer
      );
      const oldResourceDownload = await fetch(
        `${baseUrl}/api/academy/learn/${courseAId}/resources/${approvedResourceId}/download`,
        { headers: { Authorization: `Bearer ${buyerA.token}` } }
      );
      assert.equal(oldResourceDownload.status, 200);

      await pool.query(
        `UPDATE academy_course_versions
         SET update_type = 'correction', change_summary = 'Updated phase title',
             title = ?, curriculum_snapshot_json = ?, moderation_status = 'pending_review',
             submitted_at = NOW()
         WHERE id = ? AND moderation_status = 'draft'`,
        [`Phase6 Course A V2 ${suffix}`, JSON.stringify(snapshotV2), updateVersionId]
      );
      const v2Res = { insertId: updateVersionId };
      const learnWhilePending = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(learnWhilePending.status, 200);
      assert.equal((await learnWhilePending.json()).course.versionNumber, 1);
      await pool.query(
        "UPDATE academy_course_versions SET moderation_status = 'rejected', rejection_reason = 'Needs clarification.' WHERE id = ?",
        [v2Res.insertId]
      );
      const learnAfterRejection = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(learnAfterRejection.status, 200);
      assert.equal((await learnAfterRejection.json()).course.versionNumber, 1);
      await pool.query(
        "UPDATE academy_course_versions SET moderation_status = 'approved', rejection_reason = NULL, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
        [admin.id, v2Res.insertId]
      );
      await pool.query(
        "UPDATE academy_courses SET approved_version_id = ?, current_version = 2, status = 'withdrawn' WHERE id = ?",
        [v2Res.insertId, courseAId]
      );

      const learnV2 = await fetch(`${baseUrl}/api/academy/learn/p6-course-a-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      assert.equal(learnV2.status, 200);
      const v2Data = await learnV2.json();
      assert.equal(v2Data.course.versionNumber, 2);
      assert.equal(v2Data.course.purchasedVersionId, v1Id);
      assert.equal(v2Data.course.phases[0].title, "Security Foundations V2");
      const [ordersAfterUpdate] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_course_orders WHERE course_id = ? AND buyer_id = ?",
        [courseAId, buyerA.id]
      );
      assert.equal(ordersAfterUpdate.length, 1);
      assert.equal(Number(ordersAfterUpdate[0].id), acoAId);
    });

    // 4. Dispute opening & Escrow release preserve entitlement; Buyer isolation on /entitlements/my
    await test("Dispute opening and escrow release preserve entitlement; /entitlements/my isolates buyer records", async () => {
      const dispRes = await fetch(`${baseUrl}/api/disputes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${buyerA.token}`,
        },
        body: JSON.stringify({
          orderId: orderAId,
          category: "other",
          description: "Phase 6 test dispute should not revoke entitlement.",
        }),
      });
      assert.ok(dispRes.status === 201 || dispRes.status === 200);

      const relRes = await fetch(`${baseUrl}/api/escrow/orders/${orderAId}/action`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({ action: "approve", adminNotes: "Release preserves access" }),
      });
      assert.equal(relRes.status, 200);

      const accAfterRelease = await fetch(`${baseUrl}/api/academy/courses/${courseAId}/access`, {
        headers: { Authorization: `Bearer ${buyerA.token}` },
      });
      const accData = await accAfterRelease.json();
      assert.equal(accData.hasAccess, true);

      // Instructor cannot see buyerA's entitlements
      const instEnt = await fetch(`${baseUrl}/api/academy/entitlements/my`, {
        headers: { Authorization: `Bearer ${instructor.token}` },
      });
      const instEntData = await instEnt.json();
      assert.equal(instEntData.entitlements.length, 0);
    });

    // 5. Pending funding does NOT grant access; Failed outbox recovery via retry endpoint
    await test("Pending funding does not grant access; failed outbox event recovers cleanly on retry", async () => {
      const buyBRes = await fetch(`${baseUrl}/api/academy/courses/${courseBId}/purchase`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal(buyBRes.status, 201);
      const buyBData = await buyBRes.json();
      const orderBId = buyBData.escrowOrderId;
      const acoBId = buyBData.purchase.id;
      createdEscrowOrderIds.push(orderBId);

      // Simulate a pre-sync failure by deleting entitlement, resetting outbox to 'failed', and temporarily setting pending_funding
      await pool.query("DELETE FROM academy_course_entitlements WHERE academy_course_order_id = ?", [
        acoBId,
      ]);
      await pool.query(
        "UPDATE academy_course_orders SET funding_state = 'pending_funding', entitlement_sync_state = 'pending_phase6' WHERE id = ?",
        [acoBId]
      );
      await pool.query(
        "UPDATE academy_entitlement_outbox SET status = 'failed', last_error = 'Simulated transient outage' WHERE academy_course_order_id = ?",
        [acoBId]
      );

      // Retry while pending_funding -> must NOT grant access
      const retryPending = await fetch(`${baseUrl}/api/academy/admin/entitlements/retry-outbox`, {
        method: "POST",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(retryPending.status, 200);
      const pendingAccess = await fetch(`${baseUrl}/api/academy/courses/${courseBId}/access`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal((await pendingAccess.json()).hasAccess, false);

      // Now confirm funding_state = 'escrow_funded' and retry -> recovers entitlement!
      await pool.query(
        "UPDATE academy_course_orders SET funding_state = 'escrow_funded' WHERE id = ?",
        [acoBId]
      );
      const retryRecovered = await fetch(`${baseUrl}/api/academy/admin/entitlements/retry-outbox`, {
        method: "POST",
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(retryRecovered.status, 200);
      const retryData = await retryRecovered.json();
      assert.ok(retryData.processed >= 1);

      const recoveredAccess = await fetch(`${baseUrl}/api/academy/courses/${courseBId}/access`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal((await recoveredAccess.json()).hasAccess, true);

      // 6. Confirmed refund revokes entitlement & replayed funding event cannot reactivate it
      const cancelRes = await fetch(`${baseUrl}/api/escrow/orders/${orderBId}/action`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({ action: "cancel", adminNotes: "Confirmed refund test" }),
      });
      assert.equal(cancelRes.status, 200);

      const revokedLearn = await fetch(`${baseUrl}/api/academy/learn/p6-course-b-${suffix}`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      assert.equal(revokedLearn.status, 403);

      // Replay funding_confirmed event out-of-order -> must NOT reactivate
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const replayOutboxId = await enqueueAcademyOutboxEvent(conn, {
          eventKey: `escrow_funded_replay_${orderBId}`,
          eventType: "funding_confirmed",
          academyCourseOrderId: acoBId,
          escrowOrderId: orderBId,
          payload: { replay: true },
        });
        if (replayOutboxId) {
          const outRes = await processOutboxEventInTx(conn, replayOutboxId);
          assert.equal(outRes.status, "deferred_refunded");
        }
        await conn.commit();
      } finally {
        conn.release();
      }

      const stillRevoked = await fetch(`${baseUrl}/api/academy/courses/${courseBId}/access`, {
        headers: { Authorization: `Bearer ${buyerB.token}` },
      });
      const stillRevokedData = await stillRevoked.json();
      assert.equal(stillRevokedData.hasAccess, false);
      assert.equal(stillRevokedData.status, "revoked_refund");
    });
  } finally {
    for (const key of createdStorageKeys) {
      await storage.deleteObject(key).catch(() => {});
    }
    if (createdEscrowOrderIds.length > 0) {
      const eoPlaceholders = createdEscrowOrderIds.map(() => "?").join(",");
      await pool.query(
        `DELETE FROM disputes WHERE order_id IN (${eoPlaceholders})`,
        createdEscrowOrderIds
      );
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
        `DELETE alr FROM academy_learning_resources alr
         JOIN academy_courses ac ON alr.course_id = ac.id
         WHERE ac.instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE atp FROM academy_topics atp
         JOIN academy_courses ac ON atp.course_id = ac.id
         WHERE ac.instructor_id IN (${uPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE ap FROM academy_phases ap
         JOIN academy_courses ac ON ap.course_id = ac.id
         WHERE ac.instructor_id IN (${uPlaceholders})`,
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

  console.log(`\nPhase 6 Entitlements Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 6 verification runner crashed:", err);
  process.exit(1);
});
