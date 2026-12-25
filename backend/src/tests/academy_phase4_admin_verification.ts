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
  role: "user" | "admin"
): Promise<{ id: number; token: string }> {
  const hash = await bcrypt.hash("TestPass123!", 10);
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role)
     VALUES (?, ?, ?, '+251911000004', ?, 0, ?)`,
    [firstName, lastName, email, hash, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

async function createInstructorProfile(params: {
  userId: number;
  adminId: number;
  fullName: string;
  headline: string;
  status: "approved" | "suspended";
}) {
  const [appRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_applications (
      user_id, full_name, headline, biography, expertise_categories_json,
      ownership_declared, declared_at, status, reviewed_by, reviewed_at
    ) VALUES (?, ?, ?, 'Verified Phase 4 instructor biography for testing.', '["Web Development","Database Administration"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [params.userId, params.fullName, params.headline, params.adminId]
  );

  const [profRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_profiles (
      user_id, application_id, status, approved_by, approved_at,
      suspended_by, suspended_at, suspension_reason
    ) VALUES (?, ?, ?, ?, NOW(), ?, ?, ?)`,
    [
      params.userId,
      appRes.insertId,
      params.status,
      params.adminId,
      params.status === "suspended" ? params.adminId : null,
      params.status === "suspended" ? new Date() : null,
      params.status === "suspended" ? "Policy violation during test" : null,
    ]
  );

  await pool.query(
    `INSERT INTO academy_audit_logs (
      actor_id, actor_role, action, target_type, target_id, target_user_id, note
    ) VALUES (?, 'admin', ?, 'instructor_profile', ?, ?, ?)`,
    [
      params.adminId,
      params.status === "suspended" ? "instructor_suspended" : "instructor_approved",
      profRes.insertId,
      params.userId,
      params.status === "suspended" ? "Policy violation during test" : "Approved for Phase 4 test",
    ]
  );

  return { applicationId: appRes.insertId, profileId: profRes.insertId };
}

async function createCourseRow(params: {
  instructorId: number;
  adminId: number;
  title: string;
  slug: string;
  status: "draft" | "pending_review" | "active" | "inactive" | "rejected" | "withdrawn";
  withApprovedVersion?: boolean;
}) {
  const [courseRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO academy_courses (
      instructor_id, title, slug, category, short_description, summary,
      learning_objectives_json, level, language, duration, artwork_variant,
      price, ownership_declared, declared_at, status, current_version
    ) VALUES (
      ?, ?, ?, 'Web Development',
      'Structured Phase 4 test course description.',
      'Comprehensive Phase 4 course summary for reporting and investigation tests.',
      '["Understand architecture","Verify reporting"]',
      'Intermediate', 'English', '6 Weeks', 'web',
      1200, TRUE, NOW(), ?, 1
    )`,
    [params.instructorId, params.title, params.slug, params.status]
  );
  const courseId = courseRes.insertId;

  let approvedVersionId: number | null = null;
  if (params.withApprovedVersion || params.status === "active" || params.status === "pending_review" || params.status === "rejected") {
    const versionStatus =
      params.status === "active" || params.withApprovedVersion
        ? "approved"
        : params.status === "rejected"
        ? "rejected"
        : "pending_review";

    const [verRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary, title, category,
        short_description, summary, learning_objectives_json, level, language,
        duration, artwork_variant, price, curriculum_snapshot_json, moderation_status,
        submitted_by, submitted_at, reviewed_by, reviewed_at, rejection_reason
      ) VALUES (
        ?, 1, 'initial', 'Initial course submission', ?, 'Web Development',
        'Structured Phase 4 test course description.',
        'Comprehensive Phase 4 course summary.',
        '["Understand architecture","Verify reporting"]',
        'Intermediate', 'English', '6 Weeks', 'web', 1200,
        '[]', ?,
        ?, NOW(), ?, ?, ?
      )`,
      [
        courseId,
        params.title,
        versionStatus,
        params.instructorId,
        versionStatus === "pending_review" ? null : params.adminId,
        versionStatus === "pending_review" ? null : new Date(),
        versionStatus === "rejected" ? "Needs clearer objectives" : null,
      ]
    );
    if (versionStatus === "approved") {
      approvedVersionId = verRes.insertId;
      await pool.query(
        "UPDATE academy_courses SET approved_version_id = ? WHERE id = ?",
        [approvedVersionId, courseId]
      );
    }
  }

  return { courseId, approvedVersionId };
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
  const createdCourseIds: number[] = [];

  try {
    const admin = await createTestUser("Admin", "Phase4", `p4_admin_${suffix}@test.local`, "admin");
    const buyer = await createTestUser("Buyer", "Phase4", `p4_buyer_${suffix}@test.local`, "user");
    const instA = await createTestUser("Abebe", "Kebede", `p4_inst_a_${suffix}@test.local`, "user");
    const instB = await createTestUser("Sara", "Tadesse", `p4_inst_b_${suffix}@test.local`, "user");
    const instSusp = await createTestUser("Dawit", "Mekonnen", `p4_inst_susp_${suffix}@test.local`, "user");
    createdUserIds.push(admin.id, buyer.id, instA.id, instB.id, instSusp.id);

    await createInstructorProfile({
      userId: instA.id,
      adminId: admin.id,
      fullName: "Abebe Kebede",
      headline: `Fullstack Specialist ${suffix}`,
      status: "approved",
    });
    await createInstructorProfile({
      userId: instB.id,
      adminId: admin.id,
      fullName: "Sara Tadesse",
      headline: `Cloud Architect ${suffix}`,
      status: "approved",
    });
    await createInstructorProfile({
      userId: instSusp.id,
      adminId: admin.id,
      fullName: "Dawit Mekonnen",
      headline: `Suspended Educator ${suffix}`,
      status: "suspended",
    });

    // Seed courses for instA across multiple statuses
    const cDraft = await createCourseRow({
      instructorId: instA.id,
      adminId: admin.id,
      title: `Draft Course ${suffix}`,
      slug: `p4-draft-${suffix}`,
      status: "draft",
    });
    const cPending = await createCourseRow({
      instructorId: instA.id,
      adminId: admin.id,
      title: `Pending Course ${suffix}`,
      slug: `p4-pending-${suffix}`,
      status: "pending_review",
    });
    const cActive = await createCourseRow({
      instructorId: instA.id,
      adminId: admin.id,
      title: `Active Course ${suffix}`,
      slug: `p4-active-${suffix}`,
      status: "active",
      withApprovedVersion: true,
    });
    const cRejected = await createCourseRow({
      instructorId: instA.id,
      adminId: admin.id,
      title: `Rejected Course ${suffix}`,
      slug: `p4-rejected-${suffix}`,
      status: "rejected",
    });
    const cWithdrawn = await createCourseRow({
      instructorId: instA.id,
      adminId: admin.id,
      title: `Withdrawn Course ${suffix}`,
      slug: `p4-withdrawn-${suffix}`,
      status: "withdrawn",
    });
    // Seed 1 course for instB to verify report isolation
    const cOther = await createCourseRow({
      instructorId: instB.id,
      adminId: admin.id,
      title: `Other Instructor Course ${suffix}`,
      slug: `p4-other-${suffix}`,
      status: "active",
      withApprovedVersion: true,
    });

    createdCourseIds.push(
      cDraft.courseId,
      cPending.courseId,
      cActive.courseId,
      cRejected.courseId,
      cWithdrawn.courseId,
      cOther.courseId
    );

    // 1. Authorization checks
    await test("Unauthenticated and non-admin requests to admin Phase 4 endpoints are rejected", async () => {
      const noAuth = await fetch(`${baseUrl}/api/academy/admin/instructors`);
      assert.equal(noAuth.status, 401);

      const userRes = await fetch(`${baseUrl}/api/academy/admin/instructors`, {
        headers: { Authorization: `Bearer ${buyer.token}` },
      });
      assert.equal(userRes.status, 403);

      const instRes = await fetch(`${baseUrl}/api/academy/admin/instructors/${instA.id}`, {
        headers: { Authorization: `Bearer ${instA.token}` },
      });
      assert.equal(instRes.status, 403);

      const invRes = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${instA.token}`,
        },
        body: JSON.stringify({
          buyerId: buyer.id,
          courseId: cActive.courseId,
          issueSummary: "Unauthorized attempt",
        }),
      });
      assert.equal(invRes.status, 403);
    });

    // 2. Instructor self-report isolation & authorization
    await test("Ordinary and suspended users cannot access instructor self-report; approved instructor sees only own courses", async () => {
      const buyerRep = await fetch(`${baseUrl}/api/academy/instructor/reports/summary`, {
        headers: { Authorization: `Bearer ${buyer.token}` },
      });
      assert.equal(buyerRep.status, 403);

      const suspRep = await fetch(`${baseUrl}/api/academy/instructor/reports/summary`, {
        headers: { Authorization: `Bearer ${instSusp.token}` },
      });
      assert.equal(suspRep.status, 403);

      const res = await fetch(`${baseUrl}/api/academy/instructor/reports/summary`, {
        headers: { Authorization: `Bearer ${instA.token}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.report.instructorId, instA.id);
      assert.equal(data.report.courses.totalCourses, 5);
      assert.equal(data.report.courses.draftCourses, 1);
      assert.equal(data.report.courses.pendingReviewCourses, 1);
      assert.equal(data.report.courses.approvedCourses, 1);
      assert.equal(data.report.courses.rejectedCourses, 1);
      assert.equal(data.report.courses.withdrawnCourses, 1);
      assert.equal(data.report.moderationHistory.totalSubmissions, 3);
      assert.equal(data.report.moderationHistory.approvedVersions, 1);
      assert.equal(data.report.moderationHistory.rejectedVersions, 1);
      assert.equal(data.report.moderationHistory.pendingVersions, 1);
      assert.equal(data.report.enrollmentStatsSupported, false);
      assert.ok(typeof data.report.enrollmentNote === "string" && data.report.enrollmentNote.length > 0);
    });

    // 3. Admin instructor listing, search, status filter, pagination
    await test("Admin can list, search, filter by status, and paginate instructors", async () => {
      const searchRes = await fetch(
        `${baseUrl}/api/academy/admin/instructors?search=${encodeURIComponent(String(suffix))}&limit=2&page=1`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(searchRes.status, 200);
      const searchData = await searchRes.json();
      assert.equal(searchData.success, true);
      assert.equal(searchData.pagination.total, 3);
      assert.equal(searchData.pagination.totalPages, 2);
      assert.equal(searchData.instructors.length, 2);

      const suspRes = await fetch(
        `${baseUrl}/api/academy/admin/instructors?status=suspended&search=${encodeURIComponent(`p4_inst_susp_${suffix}`)}`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(suspRes.status, 200);
      const suspData = await suspRes.json();
      assert.equal(suspData.instructors.length, 1);
      assert.equal(suspData.instructors[0].userId, instSusp.id);
      assert.equal(suspData.instructors[0].status, "suspended");

      const approvedRes = await fetch(
        `${baseUrl}/api/academy/admin/instructors?status=approved&search=${encodeURIComponent(`Fullstack Specialist ${suffix}`)}`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(approvedRes.status, 200);
      const approvedData = await approvedRes.json();
      assert.equal(approvedData.instructors.length, 1);
      assert.equal(approvedData.instructors[0].userId, instA.id);
      assert.equal(approvedData.instructors[0].courseStats.totalCourses, 5);
    });

    // 4. Admin instructor detail view & admin report endpoint
    await test("Admin can view instructor details (profile, applications, courses, report, audit logs) and standalone report", async () => {
      const detailRes = await fetch(`${baseUrl}/api/academy/admin/instructors/${instA.id}`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(detailRes.status, 200);
      const detailData = await detailRes.json();
      assert.equal(detailData.success, true);
      assert.equal(detailData.profile.userId, instA.id);
      assert.equal(detailData.profile.passwordHash, undefined);
      assert.ok(Array.isArray(detailData.applications) && detailData.applications.length >= 1);
      assert.equal(detailData.courses.length, 5);
      assert.equal(detailData.report.courses.totalCourses, 5);
      assert.ok(Array.isArray(detailData.auditLogs) && detailData.auditLogs.length >= 1);

      const repRes = await fetch(`${baseUrl}/api/academy/admin/instructors/${instB.id}/report`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(repRes.status, 200);
      const repData = await repRes.json();
      assert.equal(repData.report.instructorId, instB.id);
      assert.equal(repData.report.courses.totalCourses, 1);
      assert.equal(repData.report.courses.approvedCourses, 1);

      const missingRes = await fetch(`${baseUrl}/api/academy/admin/instructors/999999999`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.equal(missingRes.status, 404);
    });

    // 5. Admin course-access investigation & deferred entitlement repair
    await test("Admin course-access investigation diagnoses course state, defers repair safely, and writes audit log", async () => {
      const badSummary = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          buyerId: buyer.id,
          courseId: cActive.courseId,
          issueSummary: "hi",
        }),
      });
      assert.equal(badSummary.status, 400);

      const missingBuyer = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          buyerId: 999999999,
          courseId: cActive.courseId,
          issueSummary: "Buyer missing check",
        }),
      });
      assert.equal(missingBuyer.status, 404);

      // Draft course -> course_has_no_approved_version
      const draftInvRes = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          buyerId: buyer.id,
          courseId: cDraft.courseId,
          issueSummary: "Buyer reports cannot access draft course.",
        }),
      });
      assert.equal(draftInvRes.status, 201);
      const draftInvData = await draftInvRes.json();
      assert.equal(draftInvData.investigation.diagnosisCode, "course_has_no_approved_version");
      assert.equal(draftInvData.investigation.status, "diagnosed");
      assert.equal(draftInvData.investigation.diagnosisDetails.repairExecuted, false);

      // Active approved course -> repair_deferred_pending_entitlement_system
      const activeInvRes = await fetch(`${baseUrl}/api/academy/admin/access-investigations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          buyerId: buyer.id,
          courseId: cActive.courseId,
          issueSummary: "Buyer reports missing access on approved course.",
        }),
      });
      assert.equal(activeInvRes.status, 201);
      const activeInvData = await activeInvRes.json();
      assert.equal(activeInvData.investigation.diagnosisCode, "entitlement_system_not_implemented");
      assert.equal(activeInvData.investigation.status, "repair_deferred_pending_entitlement_system");
      assert.equal(activeInvData.investigation.diagnosisDetails.entitlementSystemAvailable, false);
      assert.equal(activeInvData.investigation.diagnosisDetails.repairExecuted, false);

      // Verify audit log recorded
      const [auditRows] = await pool.query<RowDataPacket[]>(
        `SELECT action, target_type, target_id, target_user_id
         FROM academy_audit_logs
         WHERE action = 'course_access_investigated' AND target_id = ?`,
        [activeInvData.investigation.id]
      );
      assert.equal(auditRows.length, 1);
      assert.equal(auditRows[0].target_type, "academy_access_investigation");
      assert.equal(Number(auditRows[0].target_user_id), buyer.id);

      // Verify list endpoint
      const listRes = await fetch(
        `${baseUrl}/api/academy/admin/access-investigations?buyerId=${buyer.id}&courseId=${cActive.courseId}`,
        { headers: { Authorization: `Bearer ${admin.token}` } }
      );
      assert.equal(listRes.status, 200);
      const listData = await listRes.json();
      assert.equal(listData.success, true);
      assert.equal(listData.investigations.length, 1);
      assert.equal(listData.investigations[0].id, activeInvData.investigation.id);
    });
  } finally {
    if (createdUserIds.length > 0) {
      const userPlaceholders = createdUserIds.map(() => "?").join(",");
      await pool.query(
        `DELETE FROM academy_access_investigations WHERE reported_buyer_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `UPDATE academy_courses SET approved_version_id = NULL WHERE instructor_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE acv FROM academy_course_versions acv
         JOIN academy_courses ac ON acv.course_id = ac.id
         WHERE ac.instructor_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM academy_courses WHERE instructor_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM academy_audit_logs WHERE actor_id IN (${userPlaceholders}) OR target_user_id IN (${userPlaceholders})`,
        [...createdUserIds, ...createdUserIds]
      );
      await pool.query(
        `DELETE FROM instructor_profiles WHERE user_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(
        `DELETE FROM instructor_applications WHERE user_id IN (${userPlaceholders})`,
        createdUserIds
      );
      await pool.query(`DELETE FROM users WHERE id IN (${userPlaceholders})`, createdUserIds);
    }
    server.close();
    await pool.end();
  }

  console.log(`\nPhase 4 Admin Verification: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 4 verification runner crashed:", err);
  process.exit(1);
});
