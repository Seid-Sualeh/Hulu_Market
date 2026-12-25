import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { getInstructorCourseReport } from "./academyAdmin.service.js";
import { listBuyerEntitlements } from "./academyEntitlement.service.js";
import { listBuyerAcademyPurchases } from "./academyPurchase.service.js";

// ============================================================================
// 1. BUYER ACADEMY DASHBOARD (Authenticated Buyer Only)
// ============================================================================

export async function getBuyerAcademyDashboard(buyerId: number) {
  const [courses, purchaseHistory] = await Promise.all([
    listBuyerEntitlements(buyerId),
    listBuyerAcademyPurchases(buyerId),
  ]);

  const activeCourses = courses.filter((c) => c.status === "active").length;
  const revokedCourses = courses.filter((c) => c.status === "revoked_refund").length;
  const suspendedCourses = courses.filter((c) => c.status === "suspended").length;

  const fundedOrders = purchaseHistory.filter(
    (p) => p.fundingState === "escrow_funded" || p.fundingState === "released"
  ).length;
  const refundedOrders = purchaseHistory.filter((p) => p.fundingState === "refunded").length;

  return {
    summary: {
      activeCourses,
      revokedCourses,
      suspendedCourses,
      totalOrders: purchaseHistory.length,
      fundedOrders,
      refundedOrders,
    },
    courses,
    purchaseHistory,
  };
}

// ============================================================================
// 2. INSTRUCTOR ACADEMY DASHBOARD (Approved Instructor Only)
// ============================================================================

export async function getInstructorAcademyDashboard(
  instructorId: number,
  options?: { page?: number; limit?: number }
) {
  const page = Math.max(Number(options?.page) || 1, 1);
  const limit = Math.min(Math.max(Number(options?.limit) || 20, 1), 100);
  const offset = (page - 1) * limit;

  const [profileRows] = await pool.query<RowDataPacket[]>(
    `SELECT p.status, p.approved_at, a.full_name, a.headline
     FROM instructor_profiles p
     JOIN instructor_applications a ON p.application_id = a.id
     WHERE p.user_id = ?
     LIMIT 1`,
    [instructorId]
  );

  const report = await getInstructorCourseReport(instructorId);

  // Authoritative student & purchase aggregation (strictly scoped to instructorId)
  // Active students = distinct buyers with active entitlements (excludes refunded/revoked/pending/duplicates)
  const [studentAggRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(DISTINCT CASE WHEN e.status = 'active' THEN e.buyer_id END) AS activeStudents,
       COUNT(DISTINCT CASE WHEN e.status = 'revoked_refund' THEN e.id END) AS revokedEnrollments,
       COUNT(DISTINCT CASE WHEN aco.funding_state IN ('escrow_funded', 'released') THEN aco.id END) AS totalFundedPurchases,
       COUNT(DISTINCT CASE WHEN aco.funding_state = 'refunded' THEN aco.id END) AS refundedPurchases
     FROM academy_courses c
     LEFT JOIN academy_course_orders aco ON aco.course_id = c.id
     LEFT JOIN academy_course_entitlements e ON e.academy_course_order_id = aco.id
     WHERE c.instructor_id = ?`,
    [instructorId]
  );

  const sAgg = studentAggRows[0] || {};

  // Paginated per-course breakdown (never exposes private buyer details)
  const [courseRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       c.id,
       c.title,
       c.slug,
       c.category,
       c.level,
       c.price,
       c.status,
       c.current_version,
       c.approved_version_id,
       c.latest_rejection_reason,
       c.updated_at,
       COUNT(DISTINCT CASE WHEN e.status = 'active' THEN e.buyer_id END) AS active_students,
       COUNT(DISTINCT CASE WHEN aco.funding_state IN ('escrow_funded', 'released') THEN aco.id END) AS funded_orders,
       COUNT(DISTINCT CASE WHEN aco.funding_state = 'refunded' THEN aco.id END) AS refunded_orders
     FROM academy_courses c
     LEFT JOIN academy_course_orders aco ON aco.course_id = c.id
     LEFT JOIN academy_course_entitlements e ON e.academy_course_order_id = aco.id
     WHERE c.instructor_id = ?
     GROUP BY c.id
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT ? OFFSET ?`,
    [instructorId, limit, offset]
  );

  const profile = profileRows[0];

  return {
    instructor: {
      userId: instructorId,
      status: profile ? String(profile.status) : "unknown",
      fullName: profile ? String(profile.full_name || "") : "",
      headline: profile ? String(profile.headline || "") : "",
      approvedAt: profile?.approved_at ? new Date(profile.approved_at).toISOString() : null,
    },
    overview: report.courses,
    moderationHistory: report.moderationHistory,
    enrollmentStatsSupported: true,
    enrollmentSummary: {
      activeStudents: Number(sAgg.activeStudents || 0),
      revokedEnrollments: Number(sAgg.revokedEnrollments || 0),
      totalFundedPurchases: Number(sAgg.totalFundedPurchases || 0),
      refundedPurchases: Number(sAgg.refundedPurchases || 0),
    },
    courses: courseRows.map((c) => ({
      id: Number(c.id),
      title: String(c.title),
      slug: String(c.slug),
      category: String(c.category),
      level: String(c.level),
      price: Number(c.price),
      status: String(c.status),
      currentVersion: Number(c.current_version),
      approvedVersionId: c.approved_version_id ? Number(c.approved_version_id) : null,
      latestRejectionReason: c.latest_rejection_reason ? String(c.latest_rejection_reason) : null,
      updatedAt: new Date(c.updated_at).toISOString(),
      activeStudents: Number(c.active_students || 0),
      fundedOrders: Number(c.funded_orders || 0),
      refundedOrders: Number(c.refunded_orders || 0),
    })),
    pagination: {
      page,
      limit,
      total: report.courses.totalCourses,
      totalPages: Math.max(Math.ceil(report.courses.totalCourses / limit), 1),
    },
  };
}

// ============================================================================
// 3. ADMIN ACADEMY DASHBOARD (requireAdmin — Read-Only Aggregation)
// ============================================================================

export async function getAdminAcademyDashboard(options?: { page?: number; limit?: number }) {
  const page = Math.max(Number(options?.page) || 1, 1);
  const limit = Math.min(Math.max(Number(options?.limit) || 20, 1), 100);
  const offset = (page - 1) * limit;

  const [[instAgg], [appAgg], [courseAgg], [orderAgg], [entAgg], [outboxAgg], [invAgg]] =
    await Promise.all([
      pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS totalInstructors,
           SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approvedInstructors,
           SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedInstructors
         FROM instructor_profiles`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingApplications
         FROM instructor_applications`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS totalCourses,
           SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draftCourses,
           SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) AS pendingReviewCourses,
           SUM(CASE WHEN status = 'active' AND approved_version_id IS NOT NULL THEN 1 ELSE 0 END) AS approvedCourses,
           SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedCourses,
           SUM(CASE WHEN status = 'withdrawn' THEN 1 ELSE 0 END) AS withdrawnCourses
         FROM academy_courses`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT
           COUNT(*) AS totalCourseOrders,
           SUM(CASE WHEN aco.funding_state = 'pending_funding' THEN 1 ELSE 0 END) AS pendingFundingOrders,
           SUM(CASE WHEN aco.funding_state IN ('escrow_funded', 'released') THEN 1 ELSE 0 END) AS confirmedFundedPurchases,
           SUM(CASE WHEN aco.funding_state = 'released' THEN 1 ELSE 0 END) AS releasedOrders,
           SUM(CASE WHEN aco.funding_state = 'refunded' THEN 1 ELSE 0 END) AS refundedOrders,
           COALESCE(SUM(CASE WHEN eo.status != 'cancelled' THEN eo.amount ELSE 0 END), 0) AS totalEscrowVolumeEtb,
           COALESCE(SUM(CASE WHEN eo.status = 'success' THEN eo.amount ELSE 0 END), 0) AS releasedEscrowVolumeEtb
         FROM academy_course_orders aco
         JOIN escrow_orders eo ON aco.escrow_order_id = eo.id`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeEntitlements,
           SUM(CASE WHEN status = 'revoked_refund' THEN 1 ELSE 0 END) AS revokedEntitlements,
           SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedEntitlements
         FROM academy_course_entitlements`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingOutboxEvents,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failedOutboxEvents
         FROM academy_entitlement_outbox`
      ),
      pool.query<RowDataPacket[]>(
        `SELECT
           SUM(CASE WHEN status IN ('open', 'diagnosed', 'repair_deferred_pending_entitlement_system') THEN 1 ELSE 0 END) AS openInvestigations
         FROM academy_access_investigations`
      ),
    ]);

  const [outboxRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, event_key, event_type, academy_course_order_id, escrow_order_id,
            status, attempts, last_error, processed_at, created_at
     FROM academy_entitlement_outbox
     ORDER BY FIELD(status, 'failed', 'pending', 'processed'), id DESC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );

  const i = instAgg[0] || {};
  const a = appAgg[0] || {};
  const c = courseAgg[0] || {};
  const o = orderAgg[0] || {};
  const e = entAgg[0] || {};
  const ox = outboxAgg[0] || {};
  const iv = invAgg[0] || {};

  return {
    statistics: {
      totalInstructors: Number(i.totalInstructors || 0),
      approvedInstructors: Number(i.approvedInstructors || 0),
      suspendedInstructors: Number(i.suspendedInstructors || 0),
      pendingInstructorApplications: Number(a.pendingApplications || 0),
      totalCourses: Number(c.totalCourses || 0),
      draftCourses: Number(c.draftCourses || 0),
      pendingReviewCourses: Number(c.pendingReviewCourses || 0),
      approvedCourses: Number(c.approvedCourses || 0),
      rejectedCourses: Number(c.rejectedCourses || 0),
      withdrawnCourses: Number(c.withdrawnCourses || 0),
      totalCourseOrders: Number(o.totalCourseOrders || 0),
      pendingFundingOrders: Number(o.pendingFundingOrders || 0),
      confirmedFundedPurchases: Number(o.confirmedFundedPurchases || 0),
      releasedOrders: Number(o.releasedOrders || 0),
      refundedOrders: Number(o.refundedOrders || 0),
      activeEntitlements: Number(e.activeEntitlements || 0),
      revokedEntitlements: Number(e.revokedEntitlements || 0),
      suspendedEntitlements: Number(e.suspendedEntitlements || 0),
      pendingOutboxEvents: Number(ox.pendingOutboxEvents || 0),
      failedOutboxEvents: Number(ox.failedOutboxEvents || 0),
      openAccessInvestigations: Number(iv.openInvestigations || 0),
    },
    escrowSummary: {
      readOnly: true,
      totalActiveAndReleasedVolumeEtb: Number(o.totalEscrowVolumeEtb || 0),
      releasedVolumeEtb: Number(o.releasedEscrowVolumeEtb || 0),
    },
    outboxEvents: outboxRows.map((r) => ({
      id: Number(r.id),
      eventKey: String(r.event_key),
      eventType: String(r.event_type),
      academyCourseOrderId: Number(r.academy_course_order_id),
      escrowOrderId: Number(r.escrow_order_id),
      status: String(r.status),
      attempts: Number(r.attempts || 0),
      lastError: r.last_error ? String(r.last_error) : null,
      processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

export async function listAdminEntitlements(options?: {
  status?: string;
  courseId?: number;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(Number(options?.page) || 1, 1);
  const limit = Math.min(Math.max(Number(options?.limit) || 20, 1), 100);
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (options?.status && ["active", "revoked_refund", "suspended"].includes(options.status)) {
    conditions.push("e.status = ?");
    params.push(options.status);
  }
  if (options?.courseId) {
    conditions.push("e.course_id = ?");
    params.push(options.courseId);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM academy_course_entitlements e ${where}`,
    params
  );
  const total = Number(countRows[0]?.total || 0);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       e.id, e.buyer_id, e.course_id, e.academy_course_order_id, e.escrow_order_id,
       e.purchased_version_id, e.status, e.created_at, e.revoked_at, e.revocation_reason,
       u.first_name AS buyer_first_name, u.last_name AS buyer_last_name, u.email AS buyer_email,
       c.title AS course_title, c.slug AS course_slug
     FROM academy_course_entitlements e
     JOIN users u ON e.buyer_id = u.id
     JOIN academy_courses c ON e.course_id = c.id
     ${where}
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    entitlements: rows.map((r) => ({
      id: Number(r.id),
      buyerId: Number(r.buyer_id),
      buyerName: `${String(r.buyer_first_name || "")} ${String(r.buyer_last_name || "")}`.trim(),
      buyerEmail: String(r.buyer_email || ""),
      courseId: Number(r.course_id),
      courseTitle: String(r.course_title || ""),
      courseSlug: String(r.course_slug || ""),
      academyCourseOrderId: Number(r.academy_course_order_id),
      escrowOrderId: Number(r.escrow_order_id),
      purchasedVersionId: Number(r.purchased_version_id),
      status: String(r.status),
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      revocationReason: r.revocation_reason ? String(r.revocation_reason) : null,
      createdAt: new Date(r.created_at).toISOString(),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    },
  };
}
