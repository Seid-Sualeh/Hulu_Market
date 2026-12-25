import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { AcademyServiceError } from "./academy.service.js";
import type { CourseStatus, InstructorProfileStatus } from "./academy.types.js";

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writePhase4AuditLog(
  conn: PoolConnection,
  params: {
    actorId: number;
    actorRole: "user" | "admin";
    action: string;
    targetType: "instructor_profile" | "academy_access_investigation";
    targetId: number;
    targetUserId: number;
    note?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO academy_audit_logs (
      actor_id, actor_role, action, target_type, target_id, target_user_id, note, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.actorId,
      params.actorRole,
      params.action,
      params.targetType,
      params.targetId,
      params.targetUserId,
      params.note ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
}

// ============================================================================
// A. ADMIN INSTRUCTOR MANAGEMENT (requireAdmin)
// ============================================================================

export async function listAdminInstructors(filters: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(Number(filters.page) || 1, 1);
  const limit = Math.min(Math.max(Number(filters.limit) || 20, 1), 100);
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filters.status && (filters.status === "approved" || filters.status === "suspended")) {
    conditions.push("p.status = ?");
    params.push(filters.status);
  }

  if (filters.search && filters.search.trim()) {
    const like = `%${filters.search.trim()}%`;
    conditions.push(
      "(u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ? OR a.full_name LIKE ? OR a.headline LIKE ?)"
    );
    params.push(like, like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
     FROM instructor_profiles p
     JOIN users u ON p.user_id = u.id
     JOIN instructor_applications a ON p.application_id = a.id
     ${whereClause}`,
    params
  );
  const total = Number(countRows[0]?.total || 0);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       p.id AS profile_id,
       p.user_id,
       p.application_id,
       p.status AS profile_status,
       p.approved_by,
       p.approved_at,
       p.suspended_by,
       p.suspended_at,
       p.suspension_reason,
       u.first_name,
       u.last_name,
       u.email,
       a.full_name AS application_full_name,
       a.headline,
       a.expertise_categories_json,
       COUNT(c.id) AS total_courses,
       SUM(CASE WHEN c.status = 'active' THEN 1 ELSE 0 END) AS active_courses,
       SUM(CASE WHEN c.status = 'pending_review' THEN 1 ELSE 0 END) AS pending_courses,
       SUM(CASE WHEN c.status = 'draft' THEN 1 ELSE 0 END) AS draft_courses
     FROM instructor_profiles p
     JOIN users u ON p.user_id = u.id
     JOIN instructor_applications a ON p.application_id = a.id
     LEFT JOIN academy_courses c ON c.instructor_id = p.user_id
     ${whereClause}
     GROUP BY p.id
     ORDER BY p.approved_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    instructors: rows.map((r) => ({
      profileId: Number(r.profile_id),
      userId: Number(r.user_id),
      applicationId: Number(r.application_id),
      status: r.profile_status as InstructorProfileStatus,
      firstName: String(r.first_name || ""),
      lastName: String(r.last_name || ""),
      fullName: String(r.application_full_name || ""),
      email: String(r.email || ""),
      headline: String(r.headline || ""),
      expertiseCategories: safeJsonParse<string[]>(r.expertise_categories_json, []),
      approvedBy: Number(r.approved_by),
      approvedAt: new Date(r.approved_at).toISOString(),
      suspendedBy: r.suspended_by ? Number(r.suspended_by) : null,
      suspendedAt: r.suspended_at ? new Date(r.suspended_at).toISOString() : null,
      suspensionReason: r.suspension_reason ? String(r.suspension_reason) : null,
      courseStats: {
        totalCourses: Number(r.total_courses || 0),
        activeCourses: Number(r.active_courses || 0),
        pendingCourses: Number(r.pending_courses || 0),
        draftCourses: Number(r.draft_courses || 0),
      },
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    },
  };
}

export async function getAdminInstructorDetails(targetUserId: number) {
  const [profileRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       p.*,
       u.first_name,
       u.last_name,
       u.email,
       u.created_at AS user_created_at
     FROM instructor_profiles p
     JOIN users u ON p.user_id = u.id
     WHERE p.user_id = ?
     LIMIT 1`,
    [targetUserId]
  );

  if (profileRows.length === 0) {
    throw new AcademyServiceError(404, "Instructor profile not found.");
  }

  const p = profileRows[0];

  const [appRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, full_name, headline, biography, expertise_categories_json, portfolio_url,
            ownership_declared, status, reviewed_by, reviewed_at, rejection_reason, created_at
     FROM instructor_applications
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC`,
    [targetUserId]
  );

  const [courseRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, title, slug, category, level, price, status, current_version,
            approved_version_id, latest_rejection_reason, created_at, updated_at
     FROM academy_courses
     WHERE instructor_id = ?
     ORDER BY updated_at DESC, id DESC`,
    [targetUserId]
  );

  const [auditRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, actor_id, actor_role, action, target_type, target_id, target_user_id, note, metadata_json, created_at
     FROM academy_audit_logs
     WHERE target_user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 100`,
    [targetUserId]
  );

  const report = await getInstructorCourseReport(targetUserId);

  return {
    profile: {
      id: Number(p.id),
      userId: Number(p.user_id),
      applicationId: Number(p.application_id),
      status: p.status as InstructorProfileStatus,
      firstName: String(p.first_name || ""),
      lastName: String(p.last_name || ""),
      email: String(p.email || ""),
      userCreatedAt: new Date(p.user_created_at).toISOString(),
      approvedBy: Number(p.approved_by),
      approvedAt: new Date(p.approved_at).toISOString(),
      suspendedBy: p.suspended_by ? Number(p.suspended_by) : null,
      suspendedAt: p.suspended_at ? new Date(p.suspended_at).toISOString() : null,
      suspensionReason: p.suspension_reason ? String(p.suspension_reason) : null,
    },
    applications: appRows.map((a) => ({
      id: Number(a.id),
      fullName: String(a.full_name),
      headline: String(a.headline),
      biography: String(a.biography),
      expertiseCategories: safeJsonParse<string[]>(a.expertise_categories_json, []),
      portfolioUrl: a.portfolio_url ? String(a.portfolio_url) : null,
      ownershipDeclared: Boolean(a.ownership_declared),
      status: String(a.status),
      reviewedBy: a.reviewed_by ? Number(a.reviewed_by) : null,
      reviewedAt: a.reviewed_at ? new Date(a.reviewed_at).toISOString() : null,
      rejectionReason: a.rejection_reason ? String(a.rejection_reason) : null,
      createdAt: new Date(a.created_at).toISOString(),
    })),
    courses: courseRows.map((c) => ({
      id: Number(c.id),
      title: String(c.title),
      slug: String(c.slug),
      category: String(c.category),
      level: String(c.level),
      price: Number(c.price),
      status: c.status as CourseStatus,
      currentVersion: Number(c.current_version),
      approvedVersionId: c.approved_version_id ? Number(c.approved_version_id) : null,
      latestRejectionReason: c.latest_rejection_reason ? String(c.latest_rejection_reason) : null,
      createdAt: new Date(c.created_at).toISOString(),
      updatedAt: new Date(c.updated_at).toISOString(),
    })),
    report,
    auditLogs: auditRows.map((l) => ({
      id: Number(l.id),
      actorId: Number(l.actor_id),
      actorRole: String(l.actor_role),
      action: String(l.action),
      targetType: String(l.target_type),
      targetId: Number(l.target_id),
      note: l.note ? String(l.note) : null,
      metadata: safeJsonParse<Record<string, unknown> | null>(l.metadata_json, null),
      createdAt: new Date(l.created_at).toISOString(),
    })),
  };
}

// ============================================================================
// B. INSTRUCTOR REPORTING (Authoritative DB Counts Only — Zero Fake Stats)
// ============================================================================

export async function ensureInstructorProfileExists(instructorUserId: number): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM instructor_profiles WHERE user_id = ? LIMIT 1",
    [instructorUserId]
  );
  if (rows.length === 0) {
    throw new AcademyServiceError(404, "Instructor profile not found.");
  }
}

export async function getInstructorCourseReport(instructorUserId: number) {
  const [courseAggRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS totalCourses,
       SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draftCourses,
       SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) AS pendingReviewCourses,
       SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS approvedCourses,
       SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactiveCourses,
       SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedCourses,
       SUM(CASE WHEN status = 'withdrawn' THEN 1 ELSE 0 END) AS withdrawnCourses
     FROM academy_courses
     WHERE instructor_id = ?`,
    [instructorUserId]
  );

  const [modAggRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS totalSubmissions,
       SUM(CASE WHEN v.moderation_status = 'approved' THEN 1 ELSE 0 END) AS approvedVersions,
       SUM(CASE WHEN v.moderation_status = 'rejected' THEN 1 ELSE 0 END) AS rejectedVersions,
       SUM(CASE WHEN v.moderation_status = 'pending_review' THEN 1 ELSE 0 END) AS pendingVersions
     FROM academy_course_versions v
     JOIN academy_courses c ON v.course_id = c.id
     WHERE c.instructor_id = ?`,
    [instructorUserId]
  );

  const c = courseAggRows[0] || {};
  const m = modAggRows[0] || {};

  return {
    instructorId: instructorUserId,
    courses: {
      totalCourses: Number(c.totalCourses || 0),
      draftCourses: Number(c.draftCourses || 0),
      pendingReviewCourses: Number(c.pendingReviewCourses || 0),
      approvedCourses: Number(c.approvedCourses || 0),
      inactiveCourses: Number(c.inactiveCourses || 0),
      rejectedCourses: Number(c.rejectedCourses || 0),
      withdrawnCourses: Number(c.withdrawnCourses || 0),
    },
    moderationHistory: {
      totalSubmissions: Number(m.totalSubmissions || 0),
      approvedVersions: Number(m.approvedVersions || 0),
      rejectedVersions: Number(m.rejectedVersions || 0),
      pendingVersions: Number(m.pendingVersions || 0),
    },
    enrollmentStatsSupported: false,
    enrollmentNote:
      "Authoritative course purchase and entitlement records are scheduled for a later phase; enrollment counts are not fabricated.",
  };
}

// ============================================================================
// C. ADMIN COURSE-ACCESS INVESTIGATION (Read-Only Diagnosis + Deferred Repair)
// ============================================================================

export async function investigateCourseAccess(params: {
  buyerId: number;
  courseId: number;
  orderId?: number | null;
  issueSummary: string;
  adminUserId: number;
}) {
  const issueSummary = stripHtml(String(params.issueSummary || ""));
  if (issueSummary.length < 10 || issueSummary.length > 1000) {
    throw new AcademyServiceError(
      400,
      "Please provide a clear issue summary (10 to 1000 characters)."
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Verify buyer exists
    const [buyerRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, first_name, last_name, email FROM users WHERE id = ? LIMIT 1",
      [params.buyerId]
    );
    if (buyerRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Reported buyer account not found.");
    }

    // 2. Verify course & approved version
    const [courseRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, instructor_id, title, slug, status, approved_version_id, price
       FROM academy_courses
       WHERE id = ?
       LIMIT 1`,
      [params.courseId]
    );
    if (courseRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const course = courseRows[0];

    // 3. Check if an authoritative entitlement table exists in DB
    const [entTableRows] = await conn.query<RowDataPacket[]>(
      `SELECT TABLE_NAME
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'academy_course_entitlements'
       LIMIT 1`
    );
    const entitlementSystemAvailable = entTableRows.length > 0;

    // 4. Inspect & strictly validate referenced escrow order + Academy course order (read-only)
    let matchedOrder: Record<string, unknown> | null = null;
    if (params.orderId) {
      const [orderRows] = await conn.query<RowDataPacket[]>(
        `SELECT id, channel_id, buyer_id, seller_id, listing_type, platform, amount, status, buyer_confirmed, seller_confirmed, is_closed, created_at
         FROM escrow_orders
         WHERE id = ?
         LIMIT 1`,
        [params.orderId]
      );
      if (orderRows.length === 0) {
        await conn.rollback();
        throw new AcademyServiceError(404, "Referenced escrow order not found.");
      }

      const o = orderRows[0];
      if (String(o.listing_type) !== "academy-course" || String(o.platform) !== "ACADEMY") {
        await conn.rollback();
        throw new AcademyServiceError(
          400,
          "Referenced escrow order is not an Academy course order."
        );
      }

      if (Number(o.channel_id) !== params.courseId) {
        await conn.rollback();
        throw new AcademyServiceError(
          409,
          "Referenced escrow order does not belong to the specified course."
        );
      }

      if (Number(o.buyer_id) !== params.buyerId) {
        await conn.rollback();
        throw new AcademyServiceError(
          409,
          "Referenced escrow order does not belong to the specified buyer."
        );
      }

      const [acoRows] = await conn.query<RowDataPacket[]>(
        `SELECT id, escrow_order_id, course_id, buyer_id, approved_version_id, funding_state
         FROM academy_course_orders
         WHERE escrow_order_id = ?
         LIMIT 1`,
        [params.orderId]
      );
      if (
        acoRows.length === 0 ||
        Number(acoRows[0].course_id) !== params.courseId ||
        Number(acoRows[0].buyer_id) !== params.buyerId
      ) {
        await conn.rollback();
        throw new AcademyServiceError(
          409,
          "Academy course order snapshot does not match the referenced escrow order, course, or buyer."
        );
      }

      matchedOrder = {
        id: Number(o.id),
        academyCourseOrderId: Number(acoRows[0].id),
        courseId: Number(acoRows[0].course_id),
        approvedVersionId: Number(acoRows[0].approved_version_id),
        buyerId: Number(o.buyer_id),
        belongsToReportedBuyer: true,
        listingType: String(o.listing_type),
        platform: String(o.platform),
        amount: Number(o.amount),
        status: String(o.status),
        fundingState: String(acoRows[0].funding_state),
        isClosed: Boolean(o.is_closed),
      };
    }

    // 5. Determine diagnosis code
    let diagnosisCode = "entitlement_system_not_implemented";
    let status: "diagnosed" | "repair_deferred_pending_entitlement_system" =
      "repair_deferred_pending_entitlement_system";

    if (!course.approved_version_id) {
      diagnosisCode = "course_has_no_approved_version";
      status = "diagnosed";
    } else if (course.status !== "active" && course.status !== "withdrawn") {
      diagnosisCode = `course_not_eligible_status_${String(course.status)}`;
      status = "diagnosed";
    } else if (matchedOrder && matchedOrder.status === "cancelled") {
      diagnosisCode = "escrow_order_refunded_or_cancelled";
      status = "diagnosed";
    }

    const diagnosisDetails = {
      courseStatus: String(course.status),
      approvedVersionId: course.approved_version_id ? Number(course.approved_version_id) : null,
      entitlementSystemAvailable,
      matchedOrder,
      repairExecuted: false,
      repairDependency:
        "Course purchase and authoritative academy_course_entitlements are deferred to Phase 5; no access grant or wallet/escrow modification was performed.",
    };

    const [insRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_access_investigations (
        reported_buyer_id, course_id, order_id, issue_summary,
        diagnosis_code, diagnosis_details_json, status, investigated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.buyerId,
        params.courseId,
        params.orderId ?? null,
        issueSummary,
        diagnosisCode,
        JSON.stringify(diagnosisDetails),
        status,
        params.adminUserId,
      ]
    );

    const investigationId = insRes.insertId;

    await writePhase4AuditLog(conn, {
      actorId: params.adminUserId,
      actorRole: "admin",
      action: "course_access_investigated",
      targetType: "academy_access_investigation",
      targetId: investigationId,
      targetUserId: params.buyerId,
      note: `${diagnosisCode}: ${issueSummary}`,
      metadata: {
        courseId: params.courseId,
        orderId: params.orderId ?? null,
        diagnosisCode,
        repairExecuted: false,
      },
    });

    const [createdRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_access_investigations WHERE id = ? LIMIT 1",
      [investigationId]
    );

    await conn.commit();
    return mapInvestigationRow(createdRows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

function mapInvestigationRow(row: RowDataPacket) {
  return {
    id: Number(row.id),
    reportedBuyerId: Number(row.reported_buyer_id),
    courseId: Number(row.course_id),
    orderId: row.order_id ? Number(row.order_id) : null,
    issueSummary: String(row.issue_summary || ""),
    diagnosisCode: String(row.diagnosis_code || ""),
    diagnosisDetails: safeJsonParse<Record<string, unknown>>(row.diagnosis_details_json, {}),
    status: String(row.status),
    investigatedBy: Number(row.investigated_by),
    resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listAccessInvestigations(filters: {
  courseId?: number;
  buyerId?: number;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(Number(filters.page) || 1, 1);
  const limit = Math.min(Math.max(Number(filters.limit) || 20, 1), 100);
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filters.courseId) {
    conditions.push("course_id = ?");
    params.push(filters.courseId);
  }
  if (filters.buyerId) {
    conditions.push("reported_buyer_id = ?");
    params.push(filters.buyerId);
  }
  if (filters.status) {
    conditions.push("status = ?");
    params.push(filters.status);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_access_investigations ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return rows.map(mapInvestigationRow);
}
