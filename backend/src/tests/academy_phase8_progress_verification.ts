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
  computeCoveredSeconds,
  mergeWatchedIntervals,
} from "../modules/academy/academyProgress.service.js";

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
     VALUES (?, ?, ?, '+251911000008', ?, ?, 0, ?)`,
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
    ) VALUES (?, ?, 'Progress Instructor', 'Phase 8 test instructor.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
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

  try {
    // 1. Unit tests for unique interval coverage math
    await test("Interval merging calculates unique union without double-counting replays", () => {
      const merged = mergeWatchedIntervals([
        [0, 30],
        [10, 40],
        [40.1, 60],
        [5, 25],
      ]);
      assert.deepEqual(merged, [[0, 60]]);
      assert.equal(computeCoveredSeconds(merged), 60);

      const disjoint = mergeWatchedIntervals([
        [0, 20],
        [50, 70],
      ]);
      assert.deepEqual(disjoint, [
        [0, 20],
        [50, 70],
      ]);
      assert.equal(computeCoveredSeconds(disjoint), 40);
    });

    const admin = await createTestUser("Admin", "P8", `p8_admin_${suffix}@test.local`, "admin", 0);
    const instructor = await createTestUser("Inst", "P8", `p8_inst_${suffix}@test.local`, "user", 0);
    const studentA = await createTestUser("StudentA", "P8", `p8_sa_${suffix}@test.local`, "user", 6000);
    const studentB = await createTestUser("StudentB", "P8", `p8_sb_${suffix}@test.local`, "user", 6000);
    createdUserIds.push(admin.id, instructor.id, studentA.id, studentB.id);

    await createApprovedInstructor(instructor.id, admin.id, "Inst P8");

    // Create Course A with 2 videos (video1 = 100s, video2 = 100s) and Course Empty (0 videos)
    const [cARes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_courses (
        instructor_id, title, slug, category, short_description, summary,
        learning_objectives_json, level, language, duration, artwork_variant,
        price, ownership_declared, declared_at, status, current_version
      ) VALUES (
        ?, ?, ?, 'Web Development',
        'Phase 8 learning progress verification course.',
        'Track actual video coverage with 90% completion rule.',
        '["Track progress accurately"]',
        'Beginner', 'English', '2 Weeks', 'web',
        1000, TRUE, NOW(), 'active', 1
      )`,
      [instructor.id, `Phase8 Course ${suffix}`, `p8-course-${suffix}`]
    );
    const courseId = cARes.insertId;
    const video1Id = 8001;
    const video2Id = 8002;
    const foreignVideoId = 9999;

    const snapshot = [
      {
        id: 1,
        phaseNumber: 1,
        title: "Phase 1",
        shortDescription: "Foundations",
        iconKey: "globe",
        topics: [
          {
            id: 11,
            topicNumber: 1,
            title: "Topic 1",
            description: "Core lessons",
            videos: [
              {
                id: video1Id,
                videoNumber: 1,
                title: "Lesson 1",
                description: "First lesson",
                youtubeVideoId: "dQw4w9WgXcQ",
                url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              },
              {
                id: video2Id,
                videoNumber: 2,
                title: "Lesson 2",
                description: "Second lesson",
                youtubeVideoId: "9bZkp7q19f0",
                url: "https://www.youtube.com/watch?v=9bZkp7q19f0",
              },
            ],
            resources: [],
          },
        ],
      },
    ];

    const [vRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial submission', ?, 'Web Development',
        'Phase 8 desc.', 'Phase 8 summary.', '["Track progress"]',
        'Beginner', 'English', '2 Weeks', 'web', 1000, ?,
        'approved', ?, NOW(), ?, NOW()
      )`,
      [courseId, `Phase8 Course ${suffix}`, JSON.stringify(snapshot), instructor.id, admin.id]
    );
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      vRes.insertId,
      courseId,
    ]);

    // Empty course (0 videos)
    const [cEmptyRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_courses (
        instructor_id, title, slug, category, short_description, summary,
        learning_objectives_json, level, language, duration, artwork_variant,
        price, ownership_declared, declared_at, status, current_version
      ) VALUES (
        ?, ?, ?, 'Web Development',
        'Zero video course.', 'Zero video summary.', '["No div by zero"]',
        'Beginner', 'English', '1 Week', 'web',
        500, TRUE, NOW(), 'active', 1
      )`,
      [instructor.id, `Phase8 Empty ${suffix}`, `p8-empty-${suffix}`]
    );
    const emptyCourseId = cEmptyRes.insertId;
    const [vEmptyRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at
      ) VALUES (
        ?, 1, 'initial', 'Initial', ?, 'Web Development',
        'Zero video.', 'Zero video.', '["No div by zero"]',
        'Beginner', 'English', '1 Week', 'web', 500, '[]',
        'approved', ?, NOW(), ?, NOW()
      )`,
      [emptyCourseId, `Phase8 Empty ${suffix}`, instructor.id, admin.id]
    );
    await pool.query("UPDATE academy_courses SET approved_version_id = ? WHERE id = ?", [
      vEmptyRes.insertId,
      emptyCourseId,
    ]);

    // Enroll Student A in both courses (via authoritative purchase flow)
    const buyA = await fetch(`${baseUrl}/api/academy/courses/${courseId}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${studentA.token}` },
    });
    assert.equal(buyA.status, 201);
    createdEscrowOrderIds.push((await buyA.json()).escrowOrderId);

    const buyEmpty = await fetch(`${baseUrl}/api/academy/courses/${emptyCourseId}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${studentA.token}` },
    });
    assert.equal(buyEmpty.status, 201);
    createdEscrowOrderIds.push((await buyEmpty.json()).escrowOrderId);

    // 2. Authorization checks
    await test("Unauthenticated, unentitled, and instructor progress writes are rejected; foreign videoId rejected", async () => {
      const noAuth = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 10, watchedIntervals: [[0, 10]] }),
      });
      assert.equal(noAuth.status, 401);

      const unentitled = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentB.token}` },
        body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 10, watchedIntervals: [[0, 10]] }),
      });
      assert.equal(unentitled.status, 403);

      const instAttempt = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${instructor.token}` },
        body: JSON.stringify({
          studentId: studentA.id,
          durationSeconds: 100,
          lastPositionSeconds: 95,
          watchedIntervals: [[0, 50], [50, 95]],
        }),
      });
      assert.equal(instAttempt.status, 403);

      const foreignVideo = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${foreignVideoId}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 10, watchedIntervals: [[0, 10]] }),
      });
      assert.equal(foreignVideo.status, 404);
    });

    // 3. Input validation (invalid duration, out-of-bounds pos, oversized interval)
    await test("Invalid duration, playback position, and oversized intervals are rejected (400)", async () => {
      const badDur = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({ durationSeconds: 0, lastPositionSeconds: 0, watchedIntervals: [] }),
      });
      assert.equal(badDur.status, 400);

      const badPos = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 150, watchedIntervals: [] }),
      });
      assert.equal(badPos.status, 400);

      const oversized = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({ durationSeconds: 200, lastPositionSeconds: 150, watchedIntervals: [[0, 150]] }),
      });
      assert.equal(oversized.status, 400);
    });

    // 4. Seek-to-end & replay do NOT mark video watched; 90% unique coverage marks watched & persists
    await test("Seeking to end and replaying do not falsely complete; reaching 90% unique coverage marks watched persistently", async () => {
      // Seek straight to 98s with only 2s actually watched
      const seekRes = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          studentId: studentB.id, // spoofed, must be ignored
          durationSeconds: 100,
          lastPositionSeconds: 98,
          watchedIntervals: [[96, 98]],
          clientUpdatedAtMs: 1000,
        }),
      });
      assert.equal(seekRes.status, 200);
      const seekData = await seekRes.json();
      assert.equal(seekData.progress.isWatched, false);
      assert.equal(seekData.progress.watchedSeconds, 2);

      // Replay [0, 50] twice -> still only 52s unique (52%)
      await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          durationSeconds: 100,
          lastPositionSeconds: 50,
          watchedIntervals: [[0, 50]],
          clientUpdatedAtMs: 2000,
        }),
      });
      const replayRes = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          durationSeconds: 100,
          lastPositionSeconds: 50,
          watchedIntervals: [[0, 50]],
          clientUpdatedAtMs: 3000,
        }),
      });
      const replayData = await replayRes.json();
      assert.equal(replayData.progress.isWatched, false);
      assert.equal(replayData.progress.watchedSeconds, 52);

      // Stale clientUpdatedAtMs (500 < 3000) must NOT overwrite lastPositionSeconds (50)
      const staleRes = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          durationSeconds: 100,
          lastPositionSeconds: 5,
          watchedIntervals: [[0, 5]],
          clientUpdatedAtMs: 500,
        }),
      });
      const staleData = await staleRes.json();
      assert.equal(staleData.progress.lastPositionSeconds, 50);

      // Now watch [50, 90] -> unique total = 92s (92% >= 90%) -> COMPLETED!
      const compRes = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          durationSeconds: 100,
          lastPositionSeconds: 90,
          watchedIntervals: [[50, 90]],
          clientUpdatedAtMs: 4000,
        }),
      });
      const compData = await compRes.json();
      assert.equal(compData.progress.isWatched, true);
      assert.ok(compData.progress.completedAt);
      const firstCompletedAt = compData.progress.completedAt;

      // Subsequent replay preserves isWatched=true and original completedAt
      const afterRes = await fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video1Id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
        body: JSON.stringify({
          durationSeconds: 100,
          lastPositionSeconds: 10,
          watchedIntervals: [[0, 10]],
          clientUpdatedAtMs: 5000,
        }),
      });
      const afterData = await afterRes.json();
      assert.equal(afterData.progress.isWatched, true);
      assert.equal(afterData.progress.completedAt, firstCompletedAt);
    });

    // 5. Concurrent updates produce exactly 1 progress row
    await test("Concurrent progress updates produce exactly one row in academy_video_progress", async () => {
      await Promise.all([
        fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video2Id}/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
          body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 20, watchedIntervals: [[0, 20]] }),
        }),
        fetch(`${baseUrl}/api/academy/learn/${courseId}/videos/${video2Id}/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentA.token}` },
          body: JSON.stringify({ durationSeconds: 100, lastPositionSeconds: 40, watchedIntervals: [[20, 40]] }),
        }),
      ]);

      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT id, watched_seconds FROM academy_video_progress WHERE student_id = ? AND course_id = ? AND video_id = ?",
        [studentA.id, courseId, video2Id]
      );
      assert.equal(rows.length, 1);
      assert.equal(Number(rows[0].watched_seconds), 40);
    });

    // 6. Aggregation across topic, phase, course, and zero-video course
    await test("Course, phase, and topic progress aggregation is accurate and handles zero-video course", async () => {
      const sumRes = await fetch(`${baseUrl}/api/academy/learn/p8-course-${suffix}/progress`, {
        headers: { Authorization: `Bearer ${studentA.token}` },
      });
      assert.equal(sumRes.status, 200);
      const sumData = await sumRes.json();
      assert.equal(sumData.progress.totalVideos, 2);
      assert.equal(sumData.progress.completedVideos, 1);
      assert.equal(sumData.progress.remainingVideos, 1);
      assert.equal(sumData.progress.completionPercent, 50);
      assert.equal(sumData.progress.phases[0].completedVideos, 1);
      assert.equal(sumData.progress.phases[0].topics[0].completedVideos, 1);
      assert.equal(sumData.progress.phases[0].topics[0].completionPercent, 50);

      const emptyRes = await fetch(`${baseUrl}/api/academy/learn/p8-empty-${suffix}/progress`, {
        headers: { Authorization: `Bearer ${studentA.token}` },
      });
      assert.equal(emptyRes.status, 200);
      const emptyData = await emptyRes.json();
      assert.equal(emptyData.progress.totalVideos, 0);
      assert.equal(emptyData.progress.completionPercent, 0);
    });
  } finally {
    if (createdUserIds.length > 0) {
      const uPlaceholders = createdUserIds.map(() => "?").join(",");
      await pool.query(`DELETE FROM academy_video_progress WHERE student_id IN (${uPlaceholders})`, createdUserIds);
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

  console.log(`\nPhase 8 Progress Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 8 verification runner crashed:", err);
  process.exit(1);
});
