import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { getStorageAdapter } from "../../shared/storage/storage.service.js";
import { AcademyServiceError } from "./academy.service.js";
import { getOwnedCourseDetails } from "./academyCourses.service.js";
import type {
  AcademyPhaseRecord,
  CourseArtworkVariant,
  CourseLevel,
  CourseStatus,
} from "./academy.types.js";

export type EntitlementStatus = "active" | "revoked_refund" | "suspended";
export type OutboxEventType = "funding_confirmed" | "refund_confirmed";

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeEntitlementAuditLog(
  conn: PoolConnection,
  params: {
    actorId: number;
    actorRole: "user" | "admin";
    action: string;
    targetId: number;
    targetUserId: number;
    note?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO academy_audit_logs (
      actor_id, actor_role, action, target_type, target_id, target_user_id, note, metadata_json
    ) VALUES (?, ?, ?, 'academy_course_entitlement', ?, ?, ?, ?)`,
    [
      params.actorId,
      params.actorRole,
      params.action,
      params.targetId,
      params.targetUserId,
      params.note ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
}

/**
 * Enqueues a durable outbox event inside the caller's DB transaction.
 * Duplicate `eventKey` values are ignored idempotently.
 */
export async function enqueueAcademyOutboxEvent(
  conn: PoolConnection,
  params: {
    eventKey: string;
    eventType: OutboxEventType;
    academyCourseOrderId: number;
    escrowOrderId: number;
    payload: Record<string, unknown>;
  }
): Promise<number | null> {
  await conn.query(
    `INSERT IGNORE INTO academy_entitlement_outbox (
      event_key, event_type, academy_course_order_id, escrow_order_id, payload_json, status
    ) VALUES (?, ?, ?, ?, ?, 'pending')`,
    [
      params.eventKey,
      params.eventType,
      params.academyCourseOrderId,
      params.escrowOrderId,
      JSON.stringify(params.payload),
    ]
  );

  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT id FROM academy_entitlement_outbox WHERE event_key = ? LIMIT 1",
    [params.eventKey]
  );
  return rows.length > 0 ? Number(rows[0].id) : null;
}

/**
 * Processes a single outbox event transactionally and idempotently.
 * - `funding_confirmed`: Verifies escrow + course order + buyer/instructor/course match and creates entitlement.
 *   Never reactivates or grants an entitlement if the order was refunded/cancelled.
 * - `refund_confirmed`: Verifies confirmed refund (`funding_state = 'refunded'` & `eo.status = 'cancelled'`)
 *   and revokes any active entitlement while preserving history.
 */
export async function processOutboxEventInTx(
  conn: PoolConnection,
  outboxId: number
): Promise<{ status: "processed" | "skipped_already_processed" | "deferred_refunded" }> {
  const [outboxRows] = await conn.query<RowDataPacket[]>(
    "SELECT * FROM academy_entitlement_outbox WHERE id = ? LIMIT 1 FOR UPDATE",
    [outboxId]
  );
  if (outboxRows.length === 0) {
    throw new AcademyServiceError(404, "Entitlement outbox event not found.");
  }
  const eventRow = outboxRows[0];
  if (eventRow.status === "processed") {
    return { status: "skipped_already_processed" };
  }

  const [orderRows] = await conn.query<RowDataPacket[]>(
    `SELECT
       aco.*,
       eo.buyer_id AS eo_buyer_id,
       eo.seller_id AS eo_seller_id,
       eo.listing_type AS eo_listing_type,
       eo.status AS eo_status,
       eo.amount AS eo_amount,
       c.instructor_id AS course_instructor_id
     FROM academy_course_orders aco
     JOIN escrow_orders eo ON aco.escrow_order_id = eo.id
     JOIN academy_courses c ON aco.course_id = c.id
     WHERE aco.id = ?
     LIMIT 1
     FOR UPDATE`,
    [eventRow.academy_course_order_id]
  );

  if (orderRows.length === 0) {
    throw new AcademyServiceError(404, "Associated Academy course order not found.");
  }
  const order = orderRows[0];

  if (eventRow.event_type === "funding_confirmed") {
    // Verify order & participant integrity
    if (
      Number(order.eo_buyer_id) !== Number(order.buyer_id) ||
      Number(order.eo_seller_id) !== Number(order.instructor_id) ||
      Number(order.course_instructor_id) !== Number(order.instructor_id) ||
      String(order.eo_listing_type) !== "academy-course"
    ) {
      throw new AcademyServiceError(400, "Order participant or course integrity mismatch.");
    }

    if (Number(order.buyer_id) === Number(order.instructor_id)) {
      throw new AcademyServiceError(400, "Instructors cannot receive buyer entitlements for own course.");
    }

    // Never grant or reactivate entitlement for a refunded/cancelled order
    if (order.funding_state === "refunded" || order.eo_status === "cancelled") {
      await conn.query(
        `UPDATE academy_entitlement_outbox
         SET status = 'processed', attempts = attempts + 1, processed_at = NOW(),
             last_error = 'Skipped: order already refunded or cancelled.'
         WHERE id = ?`,
        [outboxId]
      );
      return { status: "deferred_refunded" };
    }

    // Pending/unconfirmed funding must not grant access
    if (order.funding_state !== "escrow_funded" && order.funding_state !== "released") {
      throw new AcademyServiceError(
        409,
        `Order funding is not confirmed yet (state: ${String(order.funding_state)}).`
      );
    }

    // Check if an entitlement row already exists for this order
    const [existingEnt] = await conn.query<RowDataPacket[]>(
      `SELECT id, status FROM academy_course_entitlements
       WHERE academy_course_order_id = ?
       LIMIT 1
       FOR UPDATE`,
      [order.id]
    );

    if (existingEnt.length === 0) {
      const [insRes] = await conn.query<ResultSetHeader>(
        `INSERT INTO academy_course_entitlements (
          buyer_id, course_id, academy_course_order_id, escrow_order_id,
          purchased_version_id, status, funding_event_ref
        ) VALUES (?, ?, ?, ?, ?, 'active', ?)`,
        [
          Number(order.buyer_id),
          Number(order.course_id),
          Number(order.id),
          Number(order.escrow_order_id),
          Number(order.approved_version_id),
          String(eventRow.event_key),
        ]
      );

      await conn.query(
        "UPDATE academy_course_orders SET entitlement_sync_state = 'granted' WHERE id = ?",
        [order.id]
      );

      await writeEntitlementAuditLog(conn, {
        actorId: Number(order.buyer_id),
        actorRole: "user",
        action: "course_entitlement_granted",
        targetId: insRes.insertId,
        targetUserId: Number(order.buyer_id),
        note: `Granted entitlement for course #${order.course_id} via escrow order #${order.escrow_order_id}.`,
        metadata: {
          courseId: Number(order.course_id),
          purchasedVersionId: Number(order.approved_version_id),
          escrowOrderId: Number(order.escrow_order_id),
          eventKey: String(eventRow.event_key),
        },
      });
    }

    await conn.query(
      `UPDATE academy_entitlement_outbox
       SET status = 'processed', attempts = attempts + 1, processed_at = NOW(), last_error = NULL
       WHERE id = ?`,
      [outboxId]
    );
    return { status: "processed" };
  }

  // event_type === 'refund_confirmed'
  if (order.funding_state !== "refunded" || order.eo_status !== "cancelled") {
    throw new AcademyServiceError(
      409,
      "Cannot revoke entitlement: escrow refund is not confirmed."
    );
  }

  const [entRows] = await conn.query<RowDataPacket[]>(
    `SELECT id, status FROM academy_course_entitlements
     WHERE academy_course_order_id = ?
     LIMIT 1
     FOR UPDATE`,
    [order.id]
  );

  if (entRows.length > 0 && entRows[0].status === "active") {
    await conn.query(
      `UPDATE academy_course_entitlements
       SET status = 'revoked_refund', revoked_at = NOW(),
           revocation_reason = 'Confirmed escrow refund and order cancellation.'
       WHERE id = ?`,
      [entRows[0].id]
    );

    await writeEntitlementAuditLog(conn, {
      actorId: 0,
      actorRole: "admin",
      action: "course_entitlement_revoked_refund",
      targetId: Number(entRows[0].id),
      targetUserId: Number(order.buyer_id),
      note: `Revoked entitlement due to confirmed refund on escrow order #${order.escrow_order_id}.`,
      metadata: {
        courseId: Number(order.course_id),
        escrowOrderId: Number(order.escrow_order_id),
        eventKey: String(eventRow.event_key),
      },
    });
  }

  await conn.query(
    "UPDATE academy_course_orders SET entitlement_sync_state = 'revoked' WHERE id = ?",
    [order.id]
  );

  await conn.query(
    `UPDATE academy_entitlement_outbox
     SET status = 'processed', attempts = attempts + 1, processed_at = NOW(), last_error = NULL
     WHERE id = ?`,
    [outboxId]
  );

  return { status: "processed" };
}

/**
 * Retries any pending or failed outbox events in isolated transactions.
 * Safe to invoke on startup, via scheduled job, or by admin trigger.
 */
export async function retryPendingAcademyEntitlementEvents(limit = 50): Promise<{
  attempted: number;
  processed: number;
  failed: number;
}> {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM academy_entitlement_outbox
     WHERE status IN ('pending', 'failed')
     ORDER BY id ASC
     LIMIT ?`,
    [safeLimit]
  );

  let processed = 0;
  let failed = 0;

  for (const row of rows) {
    const outboxId = Number(row.id);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await processOutboxEventInTx(conn, outboxId);
      await conn.commit();
      processed += 1;
    } catch (err: unknown) {
      try {
        await conn.rollback();
      } catch {}
      const msg = ((err as Error)?.message || "Outbox processing error").slice(0, 480);
      await pool.query(
        `UPDATE academy_entitlement_outbox
         SET status = 'failed', attempts = attempts + 1, last_error = ?
         WHERE id = ?`,
        [msg, outboxId]
      );
      failed += 1;
    } finally {
      conn.release();
    }
  }

  return { attempted: rows.length, processed, failed };
}

// ============================================================================
// BUYER ENTITLEMENT QUERIES
// ============================================================================

export async function listBuyerEntitlements(buyerId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       e.id,
       e.course_id,
       e.academy_course_order_id,
       e.escrow_order_id,
       e.purchased_version_id,
       e.status,
       e.revoked_at,
       e.revocation_reason,
       e.suspended_at,
       e.suspension_reason,
       e.created_at,
       c.slug,
       c.status AS course_status,
       c.approved_version_id AS current_approved_version_id,
       COALESCE(v_curr.title, v_orig.title) AS title,
       COALESCE(v_curr.category, v_orig.category) AS category,
       COALESCE(v_curr.short_description, v_orig.short_description) AS short_description,
       COALESCE(v_curr.level, v_orig.level) AS level,
       COALESCE(v_curr.language, v_orig.language) AS language,
       COALESCE(v_curr.duration, v_orig.duration) AS duration,
       COALESCE(v_curr.artwork_variant, v_orig.artwork_variant) AS artwork_variant,
       u.first_name AS instructor_first_name,
       u.last_name AS instructor_last_name
     FROM academy_course_entitlements e
     JOIN academy_courses c ON e.course_id = c.id
     JOIN academy_course_versions v_orig ON e.purchased_version_id = v_orig.id
     LEFT JOIN academy_course_versions v_curr ON c.approved_version_id = v_curr.id
     JOIN users u ON c.instructor_id = u.id
     WHERE e.buyer_id = ?
     ORDER BY e.created_at DESC, e.id DESC`,
    [buyerId]
  );

  return rows.map((r) => ({
    id: Number(r.id),
    courseId: Number(r.course_id),
    academyCourseOrderId: Number(r.academy_course_order_id),
    escrowOrderId: Number(r.escrow_order_id),
    purchasedVersionId: Number(r.purchased_version_id),
    currentApprovedVersionId: r.current_approved_version_id
      ? Number(r.current_approved_version_id)
      : null,
    status: String(r.status) as EntitlementStatus,
    hasAccess: r.status === "active",
    slug: String(r.slug),
    courseStatus: String(r.course_status) as CourseStatus,
    title: String(r.title || ""),
    category: String(r.category || ""),
    shortDescription: String(r.short_description || ""),
    level: String(r.level || "Beginner") as CourseLevel,
    language: String(r.language || ""),
    duration: String(r.duration || ""),
    artworkVariant: String(r.artwork_variant || "web") as CourseArtworkVariant,
    instructorName: `${String(r.instructor_first_name || "")} ${String(
      r.instructor_last_name || ""
    )}`.trim(),
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    revocationReason: r.revocation_reason ? String(r.revocation_reason) : null,
    suspendedAt: r.suspended_at ? new Date(r.suspended_at).toISOString() : null,
    suspensionReason: r.suspension_reason ? String(r.suspension_reason) : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function checkBuyerCourseAccess(courseId: number, buyerId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, status, purchased_version_id, escrow_order_id, revocation_reason, suspension_reason
     FROM academy_course_entitlements
     WHERE course_id = ? AND buyer_id = ?
     ORDER BY FIELD(status, 'active', 'suspended', 'revoked_refund'), id DESC
     LIMIT 1`,
    [courseId, buyerId]
  );

  if (rows.length === 0) {
    return {
      hasAccess: false,
      status: null as EntitlementStatus | null,
      entitlementId: null as number | null,
      escrowOrderId: null as number | null,
      reason: null as string | null,
    };
  }

  const e = rows[0];
  return {
    hasAccess: e.status === "active",
    status: String(e.status) as EntitlementStatus,
    entitlementId: Number(e.id),
    escrowOrderId: Number(e.escrow_order_id),
    reason:
      e.status === "revoked_refund"
        ? String(e.revocation_reason || "Access revoked following confirmed refund.")
        : e.status === "suspended"
        ? String(e.suspension_reason || "Access suspended by administrator.")
        : null,
  };
}

// ============================================================================
// AUTHORIZED COURSE CURRICULUM, LESSONS & PRIVATE RESOURCE ACCESS
// ============================================================================

export async function loadAuthorizedCourseAndSnapshot(params: {
  slug?: string;
  courseId?: number;
  userId: number;
  userRole: "user" | "admin";
}) {
  const [cRows] = await pool.query<RowDataPacket[]>(
    `SELECT c.id, c.slug, c.status, c.approved_version_id, c.instructor_id, c.cover_image_url,
            u.first_name AS instructor_first_name, u.last_name AS instructor_last_name
     FROM academy_courses c
     JOIN users u ON c.instructor_id = u.id
     WHERE ${params.slug ? "c.slug = ?" : "c.id = ?"}
     LIMIT 1`,
    [params.slug ?? params.courseId]
  );
  if (cRows.length === 0) {
    throw new AcademyServiceError(404, "Course not found.");
  }
  const course = cRows[0];
  const courseId = Number(course.id);
  const isOwnerInstructor = Number(course.instructor_id) === params.userId;

  // Owner instructor or admin may preview unpublished/pending courses without any entitlement or purchase
  if (!course.approved_version_id) {
    if (!isOwnerInstructor && params.userRole !== "admin") {
      throw new AcademyServiceError(404, "This course does not have an approved version.");
    }
    const owned = await getOwnedCourseDetails(courseId, Number(course.instructor_id));
    return {
      course,
      courseId,
      purchasedVersionId: 0,
      isInstructorPreview: isOwnerInstructor,
      version: {
        id: 0,
        version_number: owned.currentVersion,
        title: owned.title,
        category: owned.category,
        short_description: owned.shortDescription,
        summary: owned.summary,
        learning_objectives_json: JSON.stringify(owned.learningObjectives),
        level: owned.level,
        language: owned.language,
        duration: owned.duration,
        artwork_variant: owned.artworkVariant,
        cover_image_url: owned.coverImageUrl ?? null,
      } as RowDataPacket,
      snapshot: owned.phases ?? [],
    };
  }

  // Check authoritative entitlement (owner instructor & admin may preview; buyers require active entitlement)
  let purchasedVersionId = Number(course.approved_version_id);
  if (params.userRole !== "admin" && !isOwnerInstructor) {
    const [entRows] = await pool.query<RowDataPacket[]>(
      `SELECT id, status, purchased_version_id, revocation_reason, suspension_reason
       FROM academy_course_entitlements
       WHERE course_id = ? AND buyer_id = ?
       ORDER BY FIELD(status, 'active', 'suspended', 'revoked_refund'), id DESC
       LIMIT 1`,
      [courseId, params.userId]
    );

    if (entRows.length === 0) {
      throw new AcademyServiceError(
        403,
        "You do not have an active entitlement to access this course."
      );
    }
    const ent = entRows[0];
    if (ent.status === "revoked_refund") {
      throw new AcademyServiceError(
        403,
        "Your access to this course was revoked following a confirmed refund."
      );
    }
    if (ent.status === "suspended") {
      throw new AcademyServiceError(
        403,
        "Your access to this course is currently suspended."
      );
    }
    purchasedVersionId = Number(ent.purchased_version_id);
  }

  // Lifetime access: serve the latest approved version (even if course was later withdrawn)
  const [verRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_course_versions
     WHERE id = ? AND course_id = ? AND moderation_status = 'approved'
     LIMIT 1`,
    [course.approved_version_id, courseId]
  );
  if (verRows.length === 0) {
    throw new AcademyServiceError(404, "Approved course curriculum version not found.");
  }

  const ver = verRows[0];
  const snapshot = safeJsonParse<AcademyPhaseRecord[]>(ver.curriculum_snapshot_json, []);

  return {
    course,
    courseId,
    purchasedVersionId,
    isInstructorPreview: isOwnerInstructor,
    version: ver,
    snapshot,
  };
}

export async function getAuthorizedCourseCurriculum(
  slug: string,
  userId: number,
  userRole: "user" | "admin"
) {
  const { course, courseId, purchasedVersionId, version, snapshot } =
    await loadAuthorizedCourseAndSnapshot({ slug, userId, userRole });

  // Strip any private storage keys before returning curriculum
  const sanitizedPhases = snapshot.map((phase) => ({
    id: phase.id,
    phaseNumber: phase.phaseNumber,
    title: phase.title,
    shortDescription: phase.shortDescription,
    iconKey: phase.iconKey,
    coverImageUrl: phase.coverImageUrl ?? null,
    topics: (phase.topics || []).map((topic) => ({
      id: topic.id,
      topicNumber: topic.topicNumber,
      title: topic.title,
      shortDescription: topic.description,
      videos: (topic.videos || []).map((v) => ({
        id: v.id,
        videoNumber: v.videoNumber,
        title: v.title,
        description: v.description,
        youtubeVideoId: v.youtubeVideoId,
        youtubeUrl: v.url,
      })),
      learningResources: (topic.resources || []).map((r) => ({
        id: r.id,
        title: r.title,
        originalFilename: r.originalFilename,
        fileFormat: r.fileFormat,
        fileSizeBytes: r.fileSizeBytes,
      })),
    })),
  }));

  return {
    courseId,
    slug: String(course.slug),
    courseStatus: String(course.status) as CourseStatus,
    approvedVersionId: Number(version.id),
    versionNumber: Number(version.version_number),
    purchasedVersionId,
    title: String(version.title),
    category: String(version.category),
    shortDescription: String(version.short_description),
    summary: String(version.summary),
    learningObjectives: safeJsonParse<string[]>(version.learning_objectives_json, []),
    level: String(version.level) as CourseLevel,
    language: String(version.language),
    duration: String(version.duration),
    artworkVariant: String(version.artwork_variant) as CourseArtworkVariant,
    coverImageUrl: (version.cover_image_url || course.cover_image_url)
      ? String(version.cover_image_url || course.cover_image_url)
      : null,
    instructorName: `${String(course.instructor_first_name || "")} ${String(
      course.instructor_last_name || ""
    )}`.trim(),
    phases: sanitizedPhases,
  };
}

export async function getAuthorizedLessonDetail(params: {
  slug: string;
  phaseNumber: number;
  topicNumber: number;
  videoNumber: number;
  userId: number;
  userRole: "user" | "admin";
}) {
  const curriculum = await getAuthorizedCourseCurriculum(
    params.slug,
    params.userId,
    params.userRole
  );

  const phase = curriculum.phases.find((p) => p.phaseNumber === params.phaseNumber);
  if (!phase) {
    throw new AcademyServiceError(404, "Course phase not found.");
  }
  const topic = phase.topics[params.topicNumber - 1];
  if (!topic) {
    throw new AcademyServiceError(404, "Course topic not found.");
  }
  const video = topic.videos[params.videoNumber - 1];
  if (!video) {
    throw new AcademyServiceError(404, "Video lesson not found.");
  }

  return {
    courseTitle: curriculum.title,
    slug: curriculum.slug,
    approvedVersionId: curriculum.approvedVersionId,
    phaseNumber: phase.phaseNumber,
    phaseTitle: phase.title,
    topicNumber: params.topicNumber,
    topicTitle: topic.title,
    videoNumber: params.videoNumber,
    video,
    topicVideos: topic.videos,
  };
}

/**
 * 7-Step Resource Authorization & Private Storage Streaming:
 * 1. Authenticated userId
 * 2. Valid courseId & resourceId
 * 3. Course exists & has approved_version_id
 * 4. Active entitlement verified (or admin)
 * 5. Resource belongs to courseId in academy_learning_resources
 * 6. Resource is present in the approved version's curriculum_snapshot_json
 * 7. Stream bytes via PrivateStorageAdapter without exposing storage_key
 */
export async function authorizeAndLoadCourseResource(params: {
  courseId: number;
  resourceId: number;
  userId: number;
  userRole: "user" | "admin";
}) {
  const { courseId, snapshot } = await loadAuthorizedCourseAndSnapshot({
    courseId: params.courseId,
    userId: params.userId,
    userRole: params.userRole,
  });

  // Verify resource exists AND belongs to this courseId
  const [resRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, course_id, original_filename, file_format, mime_type, file_size_bytes, storage_key
     FROM academy_learning_resources
     WHERE id = ? AND course_id = ?
     LIMIT 1`,
    [params.resourceId, courseId]
  );
  if (resRows.length === 0) {
    throw new AcademyServiceError(404, "Learning resource not found for this course.");
  }
  const resource = resRows[0];

  // Verify resource is actually part of the approved curriculum snapshot (blocks unapproved draft files)
  let includedInApprovedSnapshot = false;
  for (const phase of snapshot) {
    for (const topic of phase.topics || []) {
      if (
        Array.isArray(topic.resources) &&
        topic.resources.some((r) => Number(r.id) === params.resourceId)
      ) {
        includedInApprovedSnapshot = true;
        break;
      }
    }
    if (includedInApprovedSnapshot) break;
  }

  if (!includedInApprovedSnapshot) {
    throw new AcademyServiceError(
      403,
      "This learning resource is not part of the approved course curriculum."
    );
  }

  const storage = getStorageAdapter();
  const buffer = await storage.getObject(String(resource.storage_key));

  return {
    buffer,
    originalFilename: String(resource.original_filename),
    fileFormat: String(resource.file_format),
    mimeType: String(resource.mime_type || "application/octet-stream"),
    fileSizeBytes: Number(resource.file_size_bytes),
  };
}
