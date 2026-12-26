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
let courseCoverImageUrl = "";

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
     VALUES ('Mod', 'Tester', ?, '+251911000002', ?, 0, ?)`,
    [email, hash, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

async function approveInstructor(userId: number, adminId: number) {
  const [appRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_applications (
      user_id, full_name, headline, biography, expertise_categories_json,
      ownership_declared, declared_at, status, reviewed_by, reviewed_at
    ) VALUES (?, 'Mod Instructor', 'Senior Instructor', 'Experienced educator in web and database systems.', '["Web Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
     VALUES (?, ?, 'approved', ?, NOW())`,
    [userId, appRes.insertId, adminId]
  );
}

function validCoursePayload(suffix: number, overrides: Record<string, unknown> = {}) {
  return {
    title: `Moderation Course ${suffix}`,
    slug: `moderation-course-${suffix}`,
    category: "Web Development",
    shortDescription: "Complete web development curriculum with structured phases and lessons.",
    summary:
      "Learn web development systematically through verified phases, topics, and YouTube lessons.",
    learningObjectives: ["Build semantic HTML", "Design responsive layouts"],
    level: "Beginner",
    language: "English",
    duration: "8 Weeks",
    artworkVariant: "web",
    coverImageUrl: courseCoverImageUrl,
    price: 1500,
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
  const inst1 = await createTestUser(`acad3_i1_${suffix}@test.local`, "user");
  const inst2 = await createTestUser(`acad3_i2_${suffix}@test.local`, "user");
  const ordinary = await createTestUser(`acad3_ord_${suffix}@test.local`, "user");
  const suspendedInst = await createTestUser(`acad3_susp_${suffix}@test.local`, "user");
  const admin1 = await createTestUser(`acad3_adm1_${suffix}@test.local`, "admin");
  const admin2 = await createTestUser(`acad3_adm2_${suffix}@test.local`, "admin");
  const createdUserIds = [
    inst1.id,
    inst2.id,
    ordinary.id,
    suspendedInst.id,
    admin1.id,
    admin2.id,
  ];

  await approveInstructor(inst1.id, admin1.id);
  await approveInstructor(inst2.id, admin1.id);
  await approveInstructor(suspendedInst.id, admin1.id);
  await pool.query("UPDATE instructor_profiles SET status = 'suspended' WHERE user_id = ?", [
    suspendedInst.id,
  ]);
  courseCoverImageUrl = `/uploads/public/moderation-cover-${suffix}.png`;
  await pool.query(
    `INSERT INTO academy_cover_image_uploads (instructor_id, public_url, mime_type, file_size_bytes)
     VALUES (?, ?, 'image/png', 68)`,
    [inst1.id, courseCoverImageUrl]
  );

  let course1Id = 0;
  let course1Slug = "";
  let phase1Id = 0;
  let topic1Id = 0;
  let ver1Id = 0;
  let ver2Id = 0;
  let ver3Id = 0;

  try {
    // Setup course1 (draft, initially incomplete)
    const cRes = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
      body: JSON.stringify(validCoursePayload(suffix)),
    });
    assert.equal(cRes.status, 201);
    const cData = ((await cRes.json()) as any).course;
    course1Id = cData.id;
    course1Slug = cData.slug;

    // 5. Incomplete courses cannot be submitted (no phases/topics/videos)
    await test("5. Incomplete draft course cannot be submitted for review (400)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      assert.equal(res.status, 400);
    });

    // Add phase, topic, and YouTube video to complete course1
    const pRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/phases`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
      body: JSON.stringify({
        title: "Phase 1: Web Basics",
        shortDescription: "Foundations of modern web markup and styling.",
        iconKey: "globe",
        coverImageUrl: courseCoverImageUrl,
      }),
    });
    phase1Id = ((await pRes.json()) as any).phase.id;

    const tRes = await fetch(
      `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/${phase1Id}/topics`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({ title: "HTML Structure", description: "Semantic tags" }),
      }
    );
    topic1Id = ((await tRes.json()) as any).topic.id;

    await fetch(
      `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/videos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({
          title: "Intro Video",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        }),
      }
    );

    // 15a. Draft course is NOT publicly accessible
    await test("15a. Draft course is hidden from public catalogue endpoints (404)", async () => {
      const catRes = await fetch(`${baseUrl}/api/academy/courses`);
      const catData = (await catRes.json()) as any;
      assert.ok(!catData.courses.some((c: any) => c.slug === course1Slug));

      const detailRes = await fetch(`${baseUrl}/api/academy/courses/${course1Slug}`);
      assert.equal(detailRes.status, 404);
    });

    // 2, 3, 4. Ordinary user, suspended instructor, and other instructor cannot submit
    await test("2, 3, 4. Ordinary user, suspended instructor, and non-owner cannot submit course (403)", async () => {
      const r1 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${ordinary.token}` },
      });
      assert.equal(r1.status, 403);

      const r2 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${suspendedInst.token}` },
      });
      assert.equal(r2.status, 403);

      const r3 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${inst2.token}` },
      });
      assert.equal(r3.status, 403);
    });

    // 1 & 6. Approved instructor submits complete course -> pending_review
    await test("1 & 6. Approved instructor submits complete course -> pending_review", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as any;
      assert.equal(data.courseStatus, "pending_review");
      assert.equal(data.version.moderationStatus, "pending_review");
      assert.equal(data.version.versionNumber, 1);
      assert.equal(data.version.coverImageUrl, courseCoverImageUrl);
      ver1Id = data.version.id;
    });

    // 7 & 15b. Pending course cannot be edited and is NOT publicly visible
    await test("7 & 15b. Pending course cannot be edited (409) and is hidden from public catalogue (404)", async () => {
      const editRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(validCoursePayload(suffix, { title: "Silent Edit Attempt" })),
      });
      assert.equal(editRes.status, 409);

      const pubRes = await fetch(`${baseUrl}/api/academy/courses/${course1Slug}`);
      assert.equal(pubRes.status, 404);
    });

    // 8. Non-admin cannot approve or reject courses
    await test("8. Non-admin cannot approve or reject course submissions (403)", async () => {
      const res = await fetch(
        `${baseUrl}/api/academy/admin/course-versions/${ver1Id}/approve`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
        }
      );
      assert.equal(res.status, 403);
    });

    // 11. Rejection without a meaningful reason is rejected (400)
    await test("11. Rejection without meaningful reason is rejected (400)", async () => {
      const res = await fetch(
        `${baseUrl}/api/academy/admin/course-versions/${ver1Id}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin1.token}` },
          body: JSON.stringify({ reason: "bad" }),
        }
      );
      assert.equal(res.status, 400);
    });

    // 10. Admin rejects v1 with meaningful reason
    await test("10. Admin rejects v1 with meaningful reason (200)", async () => {
      const res = await fetch(
        `${baseUrl}/api/academy/admin/course-versions/${ver1Id}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin1.token}` },
          body: JSON.stringify({
            reason: "Please expand the course summary and clarify Phase 1 prerequisites.",
          }),
        }
      );
      assert.equal(res.status, 200);
      const data = (await res.json()) as any;
      assert.equal(data.courseStatus, "rejected");
      assert.equal(data.version.moderationStatus, "rejected");
    });

    // 12 & 13. Rejected course can be corrected and resubmitted; v1 remains preserved
    await test("12 & 13. Rejected course is corrected and resubmitted as v2 while preserving v1", async () => {
      const patchRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(
          validCoursePayload(suffix, {
            summary:
              "Updated comprehensive course summary clearly detailing Phase 1 prerequisites and outcomes.",
          })
        ),
      });
      assert.equal(patchRes.status, 200);

      const resubRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      assert.equal(resubRes.status, 201);
      const resubData = (await resubRes.json()) as any;
      assert.equal(resubData.isResubmission, true);
      assert.equal(resubData.version.versionNumber, 2);
      ver2Id = resubData.version.id;

      const histRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/submissions`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      const histData = (await histRes.json()) as any;
      assert.equal(histData.versions.length, 2);
      const v1 = histData.versions.find((v: any) => v.id === ver1Id);
      assert.equal(v1.moderationStatus, "rejected");
      assert.match(v1.rejectionReason, /prerequisites/i);
    });

    // 14 & 9. Concurrent admin decisions allow only 1 decision; approve v2 -> active
    await test("14 & 9. Concurrent admin decisions allow exactly 1 decision; v2 approved & active", async () => {
      const [approveRes, rejectRes] = await Promise.all([
        fetch(`${baseUrl}/api/academy/admin/course-versions/${ver2Id}/approve`, {
          method: "POST",
          headers: { Authorization: `Bearer ${admin1.token}` },
        }),
        fetch(`${baseUrl}/api/academy/admin/course-versions/${ver2Id}/reject`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin2.token}` },
          body: JSON.stringify({ reason: "Concurrent moderation lock verification check." }),
        }),
      ]);

      const statuses = [approveRes.status, rejectRes.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 409]);

      // Ensure v2 is approved (if reject won race, skip or handle cleanly: test specifically approves a fresh or assert whichever won)
      const histRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/submissions`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      const histData = (await histRes.json()) as any;
      const v2 = histData.versions.find((v: any) => v.id === ver2Id);
      if (v2.moderationStatus === "rejected") {
        // Resubmit v3 and approve deterministically
        const r3 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/submit`, {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
        });
        const v3Id = ((await r3.json()) as any).version.id;
        const app3 = await fetch(
          `${baseUrl}/api/academy/admin/course-versions/${v3Id}/approve`,
          { method: "POST", headers: { Authorization: `Bearer ${admin1.token}` } }
        );
        assert.equal(app3.status, 200);
      }
    });

    // 16. Approved course is eligible for public catalogue retrieval
    await test("16. Approved active course is returned in public catalogue endpoints (200)", async () => {
      const catRes = await fetch(`${baseUrl}/api/academy/courses`);
      assert.equal(catRes.status, 200);
      const catData = (await catRes.json()) as any;
      assert.ok(catData.courses.some((c: any) => c.slug === course1Slug && c.status === "Active"));

      const detailRes = await fetch(`${baseUrl}/api/academy/courses/${course1Slug}`);
      assert.equal(detailRes.status, 200);
      const detailData = (await detailRes.json()) as any;
      assert.equal(detailData.course.slug, course1Slug);
      assert.equal(detailData.course.phases.length, 1);
    });

    // 17, 18, 19. Approved version cannot be silently overwritten; free updates vs new courses
    await test("17, 18, 19. Approved course cannot be silently edited; free update version requires moderation and preserves original scope", async () => {
      // Silent PATCH blocked (409)
      const silentPatch = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(validCoursePayload(suffix, { price: 9999 })),
      });
      assert.equal(silentPatch.status, 409);

      // Invalid updateType rejected (400)
      const invalidUpdate = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/versions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            updateType: "new_paid_course",
            changeSummary: "Attempt to convert into a new paid course.",
          }),
        }
      );
      assert.equal(invalidUpdate.status, 400);

      const draftRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/update-draft`,
        { method: "POST", headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(draftRes.status, 201);
      const draftData = (await draftRes.json()) as any;
      assert.equal(draftData.version.moderationStatus, "draft");
      const resumedDraftRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/update-draft`,
        { method: "POST", headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      const resumedDraftData = (await resumedDraftRes.json()) as any;
      assert.equal(resumedDraftData.version.id, draftData.version.id);

      const editCourseRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(
          validCoursePayload(suffix, {
            title: `Updated Moderation Course ${suffix}`,
            summary: "Updated approved course information while retaining its existing objectives.",
          })
        ),
      });
      assert.equal(editCourseRes.status, 200);
      const reloadedCourseRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      const reloadedCourseData = (await reloadedCourseRes.json()) as any;
      assert.equal(reloadedCourseData.course.title, `Updated Moderation Course ${suffix}`);
      assert.equal(reloadedCourseData.course.hasEditableUpdateDraft, true);

      const updatePhaseRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Advanced Web Components",
            shortDescription: "Add components while preserving the original course scope.",
            iconKey: "code",
            coverImageUrl: courseCoverImageUrl,
          }),
        }
      );
      assert.equal(updatePhaseRes.status, 201);
      const updatePhaseId = ((await updatePhaseRes.json()) as any).phase.id;
      const updateTopicRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/${updatePhaseId}/topics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "Reusable Components" }),
        }
      );
      assert.equal(updateTopicRes.status, 201);
      const updateTopicId = ((await updateTopicRes.json()) as any).topic.id;
      const updateVideoRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${updateTopicId}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Reusable Components Lesson",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          }),
        }
      );
      assert.equal(updateVideoRes.status, 201);

      // Valid free scope_expansion update version submitted -> pending_review while live public course stays active
      const updRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/versions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            updateType: "scope_expansion",
            changeSummary: "Added extra CSS Grid examples within original Web Development scope.",
            summary: "Expanded summary still honoring original learning objectives.",
          }),
        }
      );
      assert.equal(updRes.status, 201);
      const updData = (await updRes.json()) as any;
      ver3Id = updData.version.id;
      assert.equal(updData.version.updateType, "scope_expansion");
      assert.equal(updData.version.moderationStatus, "pending_review");
      assert.equal(updData.version.versionNumber, 3);
      assert.equal(updData.version.coverImageUrl, courseCoverImageUrl);
      assert.equal(updData.version.curriculumSnapshot.length, 2);
      const pendingPublicCourse = await fetch(`${baseUrl}/api/academy/courses/${course1Slug}`);
      const pendingPublicData = (await pendingPublicCourse.json()) as any;
      assert.equal(pendingPublicData.course.phases.length, 1);

      // Approve update version
      const appUpd = await fetch(
        `${baseUrl}/api/academy/admin/course-versions/${ver3Id}/approve`,
        { method: "POST", headers: { Authorization: `Bearer ${admin1.token}` } }
      );
      assert.equal(appUpd.status, 200);

      // Withdraw published course -> hidden from public catalogue
      const wdRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({ reason: "Course retired from new enrollments." }),
      });
      assert.equal(wdRes.status, 200);
      const afterWd = await fetch(`${baseUrl}/api/academy/courses/${course1Slug}`);
      assert.equal(afterWd.status, 404);
    });

    // 20. Notifications and audit records
    await test("20. Notifications and audit logs record moderation lifecycle accurately", async () => {
      const [notifRows] = await pool.query<RowDataPacket[]>(
        "SELECT title FROM notifications WHERE user_id = ?",
        [inst1.id]
      );
      assert.ok(notifRows.length >= 3);

      const [auditRows] = await pool.query<RowDataPacket[]>(
        "SELECT action FROM academy_audit_logs WHERE target_user_id = ?",
        [inst1.id]
      );
      const actions = new Set(auditRows.map((r) => String(r.action)));
      assert.ok(actions.has("course_submitted"));
      assert.ok(actions.has("course_rejected"));
      assert.ok(actions.has("course_resubmitted"));
      assert.ok(actions.has("course_approved"));
      assert.ok(actions.has("course_version_submitted"));
      assert.ok(actions.has("course_version_approved"));
      assert.ok(actions.has("course_withdrawn"));
    });
  } finally {
    if (course1Id) {
      await pool.query("DELETE FROM academy_course_versions WHERE course_id = ?", [course1Id]);
      await pool.query("DELETE FROM academy_videos WHERE course_id = ?", [course1Id]);
      await pool.query("DELETE FROM academy_topics WHERE course_id = ?", [course1Id]);
      await pool.query("DELETE FROM academy_phases WHERE course_id = ?", [course1Id]);
      await pool.query("DELETE FROM academy_courses WHERE id = ?", [course1Id]);
    }
    if (courseCoverImageUrl) {
      await pool.query("DELETE FROM academy_cover_image_uploads WHERE public_url = ?", [
        courseCoverImageUrl,
      ]);
    }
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

  console.log(`\n=== ACADEMY PHASE 3 MODERATION VERIFICATION: ${passed} passed, ${failed} failed ===`);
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
