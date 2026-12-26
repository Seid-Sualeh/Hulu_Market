import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { createNotification, notifyAdmins } from "../notifications/notifications.service.js";
import { AcademyServiceError } from "./academy.service.js";
import {
  assertInstructorOwnsCoverImage,
  getOwnedCourseDetails,
} from "./academyCourses.service.js";
import { validateAndNormalizeYouTubeUrl } from "./academyResourceValidator.service.js";
import type {
  AcademyCourseRecord,
  AcademyCourseVersionRecord,
  AcademyPhaseRecord,
  CourseArtworkVariant,
  CourseLevel,
  CourseStatus,
  CourseUpdateType,
  CourseVersionModerationStatus,
} from "./academy.types.js";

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

async function writeModerationAuditLog(
  conn: PoolConnection,
  params: {
    actorId: number;
    actorRole: "user" | "admin";
    action: string;
    targetType: "academy_course" | "academy_course_version";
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

function mapVersionRow(
  row: RowDataPacket,
  includeReviewerId = false
): AcademyCourseVersionRecord {
  const mapped: AcademyCourseVersionRecord = {
    id: Number(row.id),
    courseId: Number(row.course_id),
    versionNumber: Number(row.version_number),
    updateType: row.update_type as CourseUpdateType,
    changeSummary: row.change_summary ? String(row.change_summary) : null,
    title: String(row.title || ""),
    category: String(row.category || ""),
    shortDescription: String(row.short_description || ""),
    summary: String(row.summary || ""),
    learningObjectives: safeJsonParse<string[]>(row.learning_objectives_json, []),
    level: row.level as CourseLevel,
    language: String(row.language || ""),
    duration: String(row.duration || ""),
    artworkVariant: row.artwork_variant as CourseArtworkVariant,
    coverImageUrl: row.cover_image_url ? String(row.cover_image_url) : null,
    price: Number(row.price),
    curriculumSnapshot: safeJsonParse<AcademyPhaseRecord[]>(row.curriculum_snapshot_json, []),
    moderationStatus: row.moderation_status as CourseVersionModerationStatus,
    submittedBy: Number(row.submitted_by),
    submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };

  if (includeReviewerId) {
    mapped.reviewedBy = row.reviewed_by ? Number(row.reviewed_by) : null;
  }

  return mapped;
}

/**
 * Validates that a course meets completeness requirements before entering moderation review.
 */
function validateCourseCompleteness(course: AcademyCourseRecord): void {
  if (!course.ownershipDeclared) {
    throw new AcademyServiceError(400, "Course ownership declaration is required before submission.");
  }
  if (!course.title || course.title.length < 4) {
    throw new AcademyServiceError(400, "Course title is incomplete.");
  }
  if (!course.shortDescription || course.shortDescription.length < 15) {
    throw new AcademyServiceError(400, "Course short description is incomplete.");
  }
  if (!course.summary || course.summary.length < 20) {
    throw new AcademyServiceError(400, "Course summary is incomplete.");
  }
  if (!Array.isArray(course.learningObjectives) || course.learningObjectives.length === 0) {
    throw new AcademyServiceError(400, "At least one learning objective is required.");
  }
  if (!Number.isFinite(course.price) || course.price <= 0) {
    throw new AcademyServiceError(400, "Course price must be greater than zero.");
  }
  if (!course.coverImageUrl?.trim()) {
    throw new AcademyServiceError(400, "A course cover image is required before submission.");
  }

  const phases = course.phases ?? [];
  if (phases.length === 0) {
    throw new AcademyServiceError(400, "Course must contain at least one phase before submission.");
  }

  let totalTopics = 0;
  let totalVideos = 0;
  for (const phase of phases) {
    if (!phase.coverImageUrl?.trim()) {
      throw new AcademyServiceError(
        400,
        `Phase ${phase.phaseNumber} ("${phase.title}") must have a cover image before submission.`
      );
    }
    if (!phase.topics || phase.topics.length === 0) {
      throw new AcademyServiceError(
        400,
        `Phase ${phase.phaseNumber} ("${phase.title}") must contain at least one topic.`
      );
    }
    totalTopics += phase.topics.length;
    for (const topic of phase.topics) {
      for (const video of topic.videos) {
        const yt = validateAndNormalizeYouTubeUrl(video.url);
        if (!yt.valid) {
          throw new AcademyServiceError(
            400,
            `Topic "${topic.title}" contains an invalid YouTube video URL.`
          );
        }
        totalVideos += 1;
      }
    }
  }

  if (totalTopics === 0) {
    throw new AcademyServiceError(400, "Course must contain at least one topic.");
  }
  if (totalVideos === 0) {
    throw new AcademyServiceError(
      400,
      "Course must contain at least one valid YouTube video lesson before submission."
    );
  }
}

async function validateCourseCoverImageOwnership(
  course: AcademyCourseRecord,
  instructorId: number
): Promise<void> {
  if (!course.coverImageUrl) {
    throw new AcademyServiceError(400, "A course cover image is required before submission.");
  }
  await assertInstructorOwnsCoverImage(instructorId, course.coverImageUrl);
  for (const phase of course.phases ?? []) {
    if (!phase.coverImageUrl) {
      throw new AcademyServiceError(
        400,
        `Phase ${phase.phaseNumber} ("${phase.title}") must have a cover image before submission.`
      );
    }
    await assertInstructorOwnsCoverImage(instructorId, phase.coverImageUrl);
  }
}

// ============================================================================
// INSTRUCTOR SUBMISSION, WITHDRAWAL & UPDATE VERSIONING
// ============================================================================

export async function createApprovedCourseUpdateDraft(
  courseId: number,
  instructorId: number
): Promise<AcademyCourseVersionRecord> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [courseRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (courseRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const course = courseRows[0];
    if (Number(course.instructor_id) !== instructorId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Access denied. You do not own this course.");
    }
    if (course.status !== "active" || !course.approved_version_id) {
      await conn.rollback();
      throw new AcademyServiceError(409, "Only approved active courses can create update drafts.");
    }

    const [pendingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_course_versions WHERE course_id = ? AND moderation_status = 'pending_review' LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (pendingRows.length > 0) {
      await conn.rollback();
      throw new AcademyServiceError(409, "Course updates cannot be edited while a submission is pending review.");
    }

    const [draftRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE course_id = ? AND moderation_status = 'draft' ORDER BY version_number DESC LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (draftRows.length > 0) {
      await conn.commit();
      return mapVersionRow(draftRows[0], false);
    }

    const fullCourse = await getOwnedCourseDetails(courseId, instructorId);
    const [maxRows] = await conn.query<RowDataPacket[]>(
      "SELECT COALESCE(MAX(version_number), 0) AS max_version FROM academy_course_versions WHERE course_id = ? FOR UPDATE",
      [courseId]
    );
    const versionNumber = Number(maxRows[0].max_version) + 1;
    const [insertResult] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary,
        title, category, short_description, summary, learning_objectives_json,
        level, language, duration, artwork_variant, price, cover_image_url,
        curriculum_snapshot_json, moderation_status, submitted_by
      ) VALUES (?, ?, 'correction', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
      [
        courseId,
        versionNumber,
        fullCourse.title,
        fullCourse.category,
        fullCourse.shortDescription,
        fullCourse.summary,
        JSON.stringify(fullCourse.learningObjectives),
        fullCourse.level,
        fullCourse.language,
        fullCourse.duration,
        fullCourse.artworkVariant,
        fullCourse.price,
        fullCourse.coverImageUrl,
        JSON.stringify(fullCourse.phases ?? []),
        instructorId,
      ]
    );
    const [versionRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [insertResult.insertId]
    );
    await writeModerationAuditLog(conn, {
      actorId: instructorId,
      actorRole: "user",
      action: "course_update_draft_created",
      targetType: "academy_course_version",
      targetId: Number(insertResult.insertId),
      targetUserId: instructorId,
      metadata: { courseId, versionNumber },
    });
    await conn.commit();
    return mapVersionRow(versionRows[0], false);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function submitCourseForReview(
  courseId: number,
  instructorId: number,
  rawOptions?: { updateType?: unknown; changeSummary?: unknown }
): Promise<{ courseStatus: CourseStatus; version: AcademyCourseVersionRecord; isResubmission: boolean }> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const courseRow = cRows[0];
    if (Number(courseRow.instructor_id) !== instructorId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Access denied. You do not own this course.");
    }

    const currentStatus = String(courseRow.status) as CourseStatus;
    if (currentStatus === "pending_review") {
      await conn.rollback();
      throw new AcademyServiceError(409, "This course already has a submission pending review.");
    }
    if (currentStatus === "withdrawn") {
      await conn.rollback();
      throw new AcademyServiceError(409, "Withdrawn courses cannot be submitted for review.");
    }
    if (!["draft", "rejected"].includes(currentStatus)) {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        `Use the course update version endpoint for '${currentStatus}' courses.`
      );
    }

    // The course row lock prevents edits between reading the working curriculum and snapshotting it.
    const fullCourse = await getOwnedCourseDetails(courseId, instructorId);
    validateCourseCompleteness(fullCourse);
    await validateCourseCoverImageOwnership(fullCourse, instructorId);

    const [priorVersions] = await conn.query<RowDataPacket[]>(
      "SELECT id, version_number FROM academy_course_versions WHERE course_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE",
      [courseId]
    );
    const isResubmission = currentStatus === "rejected" || priorVersions.length > 0;
    const nextVersionNumber =
      priorVersions.length > 0 ? Number(priorVersions[0].version_number) + 1 : 1;

    const updateType: CourseUpdateType =
      rawOptions?.updateType === "correction" || rawOptions?.updateType === "scope_expansion"
        ? rawOptions.updateType
        : "initial";
    const changeSummary = rawOptions?.changeSummary
      ? stripHtml(String(rawOptions.changeSummary)).slice(0, 1000) || null
      : isResubmission
      ? "Resubmitted after addressing moderation feedback."
      : "Initial course submission.";

    const [verRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_course_versions (
        course_id, version_number, update_type, change_summary,
        title, category, short_description, summary, learning_objectives_json,
        level, language, duration, artwork_variant, price,
        cover_image_url, curriculum_snapshot_json, moderation_status, submitted_by, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, NOW())`,
      [
        courseId,
        nextVersionNumber,
        updateType,
        changeSummary,
        fullCourse.title,
        fullCourse.category,
        fullCourse.shortDescription,
        fullCourse.summary,
        JSON.stringify(fullCourse.learningObjectives),
        fullCourse.level,
        fullCourse.language,
        fullCourse.duration,
        fullCourse.artworkVariant,
        fullCourse.price,
        fullCourse.coverImageUrl,
        JSON.stringify(fullCourse.phases ?? []),
        instructorId,
      ]
    );

    const versionId = verRes.insertId;

    await conn.query(
      "UPDATE academy_courses SET status = 'pending_review', current_version = ? WHERE id = ?",
      [nextVersionNumber, courseId]
    );

    await writeModerationAuditLog(conn, {
      actorId: instructorId,
      actorRole: "user",
      action: isResubmission ? "course_resubmitted" : "course_submitted",
      targetType: "academy_course_version",
      targetId: versionId,
      targetUserId: instructorId,
      note: changeSummary,
      metadata: { courseId, versionNumber: nextVersionNumber, updateType },
    });

    await createNotification({
      userId: instructorId,
      type: "system",
      title: isResubmission ? "Course Resubmitted for Review" : "Course Submitted for Review",
      message: `Your course "${fullCourse.title}" (v${nextVersionNumber}) has been submitted for administrator moderation.`,
      actionUrl: "/educational-videos",
      actionLabel: "View Academy",
      eventKey: `academy_course_submitted_${versionId}`,
      conn,
    });

    await notifyAdmins({
      type: "system",
      title: isResubmission
        ? "Course Resubmission Awaiting Review"
        : "New Course Submission Awaiting Review",
      message: `Course "${fullCourse.title}" (v${nextVersionNumber}) is awaiting moderation review.`,
      actionUrl: "/admin",
      actionLabel: "Review Courses",
      eventKey: `academy_admin_course_review_${versionId}`,
      conn,
    });

    const [verRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [versionId]
    );

    await conn.commit();
    return {
      courseStatus: "pending_review",
      version: mapVersionRow(verRows[0], false),
      isResubmission,
    };
  } catch (err: unknown) {
    try {
      await conn.rollback();
    } catch {}
    if (err instanceof AcademyServiceError) throw err;
    if ((err as { code?: string })?.code === "ER_DUP_ENTRY") {
      throw new AcademyServiceError(409, "A submission for this course is already pending review.");
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Allows an approved instructor to submit a free update (correction or scope_expansion)
 * to an already approved active course, without silently altering the live approved version.
 */
export async function submitApprovedCourseUpdateVersion(
  courseId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyCourseVersionRecord> {
  const updateTypeRaw = String(rawBody.updateType || "");
  if (updateTypeRaw !== "correction" && updateTypeRaw !== "scope_expansion") {
    throw new AcademyServiceError(
      400,
      "Update type must be 'correction' or 'scope_expansion'. Distinct courses with new objectives require a separate course."
    );
  }
  const changeSummary = stripHtml(String(rawBody.changeSummary || ""));
  if (changeSummary.length < 10 || changeSummary.length > 1000) {
    throw new AcademyServiceError(
      400,
      "Provide a meaningful change summary (10 to 1000 characters) for this course update."
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const courseRow = cRows[0];
    if (Number(courseRow.instructor_id) !== instructorId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Access denied. You do not own this course.");
    }
    if (courseRow.status !== "active" || !courseRow.approved_version_id) {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        "Only active approved courses can submit update versions."
      );
    }

    const fullCourse = await getOwnedCourseDetails(courseId, instructorId);
    validateCourseCompleteness(fullCourse);
    await validateCourseCoverImageOwnership(fullCourse, instructorId);

    const [pendingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_course_versions WHERE course_id = ? AND moderation_status = 'pending_review' LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (pendingRows.length > 0) {
      await conn.rollback();
      throw new AcademyServiceError(409, "Course updates cannot be submitted while another review is pending.");
    }

    const [draftRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE course_id = ? AND moderation_status = 'draft' ORDER BY version_number DESC LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (draftRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(409, "Create or resume an editable update draft before submitting.");
    }

    // Load original approved learning objectives to prevent replacing scope with unrelated content
    const [approvedVerRows] = await conn.query<RowDataPacket[]>(
      "SELECT learning_objectives_json FROM academy_course_versions WHERE id = ? LIMIT 1",
      [courseRow.approved_version_id]
    );
    const originalObjectives =
      approvedVerRows.length > 0
        ? safeJsonParse<string[]>(approvedVerRows[0].learning_objectives_json, [])
        : fullCourse.learningObjectives;

    // If caller passes updated description/summary/curriculum snapshot, validate & keep original objectives
    const nextTitle = rawBody.title
      ? stripHtml(String(rawBody.title)).slice(0, 200)
      : fullCourse.title;
    const nextShortDesc = rawBody.shortDescription
      ? stripHtml(String(rawBody.shortDescription)).slice(0, 500)
      : fullCourse.shortDescription;
    const nextSummary = rawBody.summary
      ? stripHtml(String(rawBody.summary)).slice(0, 3000)
      : fullCourse.summary;

    const draft = draftRows[0];
    const versionId = Number(draft.id);
    const nextVersionNumber = Number(draft.version_number);
    await conn.query(
      `UPDATE academy_course_versions
       SET update_type = ?, change_summary = ?, title = ?, category = ?,
           short_description = ?, summary = ?, learning_objectives_json = ?,
           level = ?, language = ?, duration = ?, artwork_variant = ?, price = ?,
           cover_image_url = ?, curriculum_snapshot_json = ?, moderation_status = 'pending_review',
           submitted_by = ?, submitted_at = NOW()
       WHERE id = ? AND moderation_status = 'draft'`,
      [
        updateTypeRaw,
        changeSummary,
        nextTitle,
        fullCourse.category,
        nextShortDesc,
        nextSummary,
        JSON.stringify(originalObjectives),
        fullCourse.level,
        fullCourse.language,
        fullCourse.duration,
        fullCourse.artworkVariant,
        fullCourse.price,
        fullCourse.coverImageUrl,
        JSON.stringify(fullCourse.phases ?? []),
        instructorId,
        versionId,
      ]
    );

    await writeModerationAuditLog(conn, {
      actorId: instructorId,
      actorRole: "user",
      action: "course_version_submitted",
      targetType: "academy_course_version",
      targetId: versionId,
      targetUserId: instructorId,
      note: changeSummary,
      metadata: { courseId, versionNumber: nextVersionNumber, updateType: updateTypeRaw },
    });

    await notifyAdmins({
      type: "system",
      title: "Course Update Version Awaiting Review",
      message: `An update (${updateTypeRaw}, v${nextVersionNumber}) for "${nextTitle}" requires moderation.`,
      actionUrl: "/admin",
      actionLabel: "Review Updates",
      eventKey: `academy_admin_course_review_${versionId}`,
      conn,
    });

    const [verRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [versionId]
    );
    await conn.commit();
    return mapVersionRow(verRows[0], false);
  } catch (err: unknown) {
    try {
      await conn.rollback();
    } catch {}
    if (err instanceof AcademyServiceError) throw err;
    if ((err as { code?: string })?.code === "ER_DUP_ENTRY") {
      throw new AcademyServiceError(
        409,
        "A version update for this course is already pending review."
      );
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function withdrawPendingSubmission(
  courseId: number,
  instructorId: number
): Promise<{ courseStatus: CourseStatus; version: AcademyCourseVersionRecord }> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const course = cRows[0];
    if (Number(course.instructor_id) !== instructorId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Access denied. You do not own this course.");
    }

    const [pendingRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE course_id = ? AND moderation_status = 'pending_review' LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (pendingRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(409, "No pending submission exists for this course.");
    }
    const pendingVer = pendingRows[0];

    await conn.query(
      "UPDATE academy_course_versions SET moderation_status = 'withdrawn' WHERE id = ?",
      [pendingVer.id]
    );

    const nextCourseStatus: CourseStatus = course.approved_version_id ? "active" : "draft";
    if (course.status === "pending_review") {
      await conn.query("UPDATE academy_courses SET status = ? WHERE id = ?", [
        nextCourseStatus,
        courseId,
      ]);
    }

    await writeModerationAuditLog(conn, {
      actorId: instructorId,
      actorRole: "user",
      action: "course_submission_withdrawn",
      targetType: "academy_course_version",
      targetId: Number(pendingVer.id),
      targetUserId: instructorId,
      metadata: { courseId, versionNumber: Number(pendingVer.version_number) },
    });

    const [updatedVer] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [pendingVer.id]
    );
    await conn.commit();

    return {
      courseStatus: nextCourseStatus,
      version: mapVersionRow(updatedVer[0], false),
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function withdrawPublishedCourse(
  courseId: number,
  instructorId: number,
  rawReason?: string
): Promise<CourseStatus> {
  const reason = rawReason ? stripHtml(rawReason).slice(0, 500) : "Withdrawn by instructor.";
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const course = cRows[0];
    if (Number(course.instructor_id) !== instructorId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Access denied. You do not own this course.");
    }
    if (course.status !== "active") {
      await conn.rollback();
      throw new AcademyServiceError(409, "Only active published courses can be withdrawn.");
    }

    await conn.query("UPDATE academy_courses SET status = 'withdrawn' WHERE id = ?", [courseId]);

    await writeModerationAuditLog(conn, {
      actorId: instructorId,
      actorRole: "user",
      action: "course_withdrawn",
      targetType: "academy_course",
      targetId: courseId,
      targetUserId: instructorId,
      note: reason,
    });

    await conn.commit();
    return "withdrawn";
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function getInstructorCourseSubmissionHistory(
  courseId: number,
  instructorId: number
): Promise<{
  courseStatus: CourseStatus;
  latestRejectionReason: string | null;
  approvedVersionId: number | null;
  versions: AcademyCourseVersionRecord[];
}> {
  const [cRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, instructor_id, status, latest_rejection_reason, approved_version_id FROM academy_courses WHERE id = ? LIMIT 1",
    [courseId]
  );
  if (cRows.length === 0) {
    throw new AcademyServiceError(404, "Course not found.");
  }
  if (Number(cRows[0].instructor_id) !== instructorId) {
    throw new AcademyServiceError(403, "Access denied. You do not own this course.");
  }

  const [verRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_course_versions WHERE course_id = ? ORDER BY version_number DESC",
    [courseId]
  );

  return {
    courseStatus: cRows[0].status as CourseStatus,
    latestRejectionReason: cRows[0].latest_rejection_reason
      ? String(cRows[0].latest_rejection_reason)
      : null,
    approvedVersionId: cRows[0].approved_version_id ? Number(cRows[0].approved_version_id) : null,
    versions: verRows.map((r) => mapVersionRow(r, false)),
  };
}

// ============================================================================
// ADMINISTRATOR COURSE MODERATION (Protected by requireAdmin)
// ============================================================================

export async function listAdminCourseSubmissions(statusFilter?: string) {
  const conditions: string[] = [];
  const params: string[] = [];
  if (statusFilter && ["pending_review", "approved", "rejected", "withdrawn"].includes(statusFilter)) {
    conditions.push("v.moderation_status = ?");
    params.push(statusFilter);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       v.*,
       c.slug AS course_slug,
       c.status AS course_status,
       c.instructor_id,
       u.email AS instructor_email,
       u.first_name AS instructor_first_name,
       u.last_name AS instructor_last_name
     FROM academy_course_versions v
     JOIN academy_courses c ON v.course_id = c.id
     JOIN users u ON c.instructor_id = u.id
     ${whereClause}
     ORDER BY v.submitted_at DESC, v.id DESC`,
    params
  );

  return rows.map((row) => ({
    ...mapVersionRow(row, true),
    courseSlug: String(row.course_slug || ""),
    courseStatus: row.course_status as CourseStatus,
    instructorId: Number(row.instructor_id),
    instructorEmail: String(row.instructor_email || ""),
    instructorName: `${String(row.instructor_first_name || "")} ${String(
      row.instructor_last_name || ""
    )}`.trim(),
  }));
}

export async function getAdminCourseSubmissionDetails(courseId: number) {
  const [cRows] = await pool.query<RowDataPacket[]>(
    `SELECT c.*, u.email AS instructor_email, u.first_name, u.last_name
     FROM academy_courses c
     JOIN users u ON c.instructor_id = u.id
     WHERE c.id = ?
     LIMIT 1`,
    [courseId]
  );
  if (cRows.length === 0) {
    throw new AcademyServiceError(404, "Course not found.");
  }

  const [verRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_course_versions WHERE course_id = ? ORDER BY version_number DESC",
    [courseId]
  );
  const [auditRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_audit_logs
     WHERE (target_type = 'academy_course' AND target_id = ?)
        OR (target_type = 'academy_course_version' AND JSON_EXTRACT(metadata_json, '$.courseId') = ?)
     ORDER BY created_at DESC, id DESC
     LIMIT 50`,
    [courseId, courseId]
  );

  return {
    course: {
      id: Number(cRows[0].id),
      instructorId: Number(cRows[0].instructor_id),
      instructorEmail: String(cRows[0].instructor_email),
      instructorName: `${String(cRows[0].first_name || "")} ${String(
        cRows[0].last_name || ""
      )}`.trim(),
      title: String(cRows[0].title),
      slug: String(cRows[0].slug),
      status: cRows[0].status as CourseStatus,
      currentVersion: Number(cRows[0].current_version),
      approvedVersionId: cRows[0].approved_version_id
        ? Number(cRows[0].approved_version_id)
        : null,
      latestRejectionReason: cRows[0].latest_rejection_reason
        ? String(cRows[0].latest_rejection_reason)
        : null,
    },
    versions: verRows.map((r) => mapVersionRow(r, true)),
    auditLogs: auditRows,
  };
}

export async function approveCourseVersion(
  versionId: number,
  adminUserId: number
): Promise<{ version: AcademyCourseVersionRecord; courseStatus: CourseStatus }> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [vRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1 FOR UPDATE",
      [versionId]
    );
    if (vRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course submission version not found.");
    }
    const ver = vRows[0];
    const courseId = Number(ver.course_id);

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Parent course not found.");
    }
    const course = cRows[0];
    const instructorId = Number(course.instructor_id);

    if (instructorId === adminUserId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Administrators cannot approve their own courses.");
    }

    if (ver.moderation_status !== "pending_review") {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        `Course submission has already been ${ver.moderation_status} and cannot be approved.`
      );
    }

    await conn.query(
      `UPDATE academy_course_versions
       SET moderation_status = 'approved', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = NULL
       WHERE id = ?`,
      [adminUserId, versionId]
    );

    const isUpdateVersion = Number(ver.version_number) > 1 && Boolean(course.approved_version_id);

    await conn.query(
      `UPDATE academy_courses
       SET status = 'active',
           approved_version_id = ?,
           current_version = ?,
           latest_rejection_reason = NULL
       WHERE id = ?`,
      [versionId, ver.version_number, courseId]
    );

    await writeModerationAuditLog(conn, {
      actorId: adminUserId,
      actorRole: "admin",
      action: isUpdateVersion ? "course_version_approved" : "course_approved",
      targetType: "academy_course_version",
      targetId: versionId,
      targetUserId: instructorId,
      metadata: {
        courseId,
        versionNumber: Number(ver.version_number),
        updateType: ver.update_type,
      },
    });

    await createNotification({
      userId: instructorId,
      type: "system",
      title: isUpdateVersion ? "Course Update Approved" : "Course Approved & Published",
      message: `Your course "${ver.title}" (v${ver.version_number}) has been approved by Hulu Market Academy moderation.`,
      actionUrl: `/educational-videos/${course.slug}`,
      actionLabel: "View Course",
      eventKey: `academy_course_approved_${versionId}`,
      conn,
    });

    const [updatedVer] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [versionId]
    );
    await conn.commit();

    return {
      version: mapVersionRow(updatedVer[0], true),
      courseStatus: "active",
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function rejectCourseVersion(
  versionId: number,
  adminUserId: number,
  rawReason: string
): Promise<{ version: AcademyCourseVersionRecord; courseStatus: CourseStatus }> {
  const reason = stripHtml(String(rawReason || ""));
  if (reason.length < 10 || reason.length > 1000) {
    throw new AcademyServiceError(
      400,
      "A meaningful rejection reason (10 to 1000 characters) is required."
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [vRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1 FOR UPDATE",
      [versionId]
    );
    if (vRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course submission version not found.");
    }
    const ver = vRows[0];
    const courseId = Number(ver.course_id);

    const [cRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
      [courseId]
    );
    if (cRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Parent course not found.");
    }
    const course = cRows[0];
    const instructorId = Number(course.instructor_id);

    if (instructorId === adminUserId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Administrators cannot review their own courses.");
    }

    if (ver.moderation_status !== "pending_review") {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        `Course submission has already been ${ver.moderation_status} and cannot be rejected.`
      );
    }

    await conn.query(
      `UPDATE academy_course_versions
       SET moderation_status = 'rejected', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = ?
       WHERE id = ?`,
      [adminUserId, reason, versionId]
    );

    const isUpdateVersion = Number(ver.version_number) > 1 && Boolean(course.approved_version_id);
    const nextCourseStatus: CourseStatus = course.approved_version_id ? "active" : "rejected";

    await conn.query(
      "UPDATE academy_courses SET status = ?, latest_rejection_reason = ? WHERE id = ?",
      [nextCourseStatus, reason, courseId]
    );

    await writeModerationAuditLog(conn, {
      actorId: adminUserId,
      actorRole: "admin",
      action: isUpdateVersion ? "course_version_rejected" : "course_rejected",
      targetType: "academy_course_version",
      targetId: versionId,
      targetUserId: instructorId,
      note: reason,
      metadata: { courseId, versionNumber: Number(ver.version_number) },
    });

    await createNotification({
      userId: instructorId,
      type: "system",
      title: isUpdateVersion ? "Course Update Rejected" : "Course Submission Rejected",
      message: `Your submission for "${ver.title}" (v${ver.version_number}) was not approved. Reason: ${reason}`,
      actionUrl: "/educational-videos",
      actionLabel: "View Feedback",
      eventKey: `academy_course_rejected_${versionId}`,
      conn,
    });

    const [updatedVer] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_course_versions WHERE id = ? LIMIT 1",
      [versionId]
    );
    await conn.commit();

    return {
      version: mapVersionRow(updatedVer[0], true),
      courseStatus: nextCourseStatus,
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

// ============================================================================
// PUBLIC CATALOGUE ELIGIBILITY (Approved & Active Versions Only)
// ============================================================================

export async function listPublicCatalogueCourses(filters?: {
  category?: string;
  search?: string;
}) {
  const conditions = ["c.status = 'active'", "v.moderation_status = 'approved'"];
  const params: string[] = [];

  if (filters?.category && filters.category !== "All") {
    conditions.push("v.category = ?");
    params.push(filters.category.trim());
  }

  if (filters?.search && filters.search.trim()) {
    const like = `%${filters.search.trim()}%`;
    conditions.push("(v.title LIKE ? OR v.short_description LIKE ? OR v.category LIKE ?)");
    params.push(like, like, like);
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       c.id AS course_id,
       c.slug,
       c.status AS course_status,
       c.cover_image_url AS course_cover_image_url,
       v.id AS version_id,
       v.version_number,
       v.title,
       v.category,
       v.short_description,
       v.summary,
       v.learning_objectives_json,
       v.level,
       v.language,
       v.duration,
       v.artwork_variant,
       v.price,
       v.curriculum_snapshot_json,
       u.first_name AS instructor_first_name,
       u.last_name AS instructor_last_name
     FROM academy_courses c
     JOIN academy_course_versions v ON c.approved_version_id = v.id
     JOIN users u ON c.instructor_id = u.id
     WHERE ${conditions.join(" AND ")}
     ORDER BY v.reviewed_at DESC, c.id DESC`,
    params
  );

  return rows.map((row) => {
    const snapshot = safeJsonParse<AcademyPhaseRecord[]>(row.curriculum_snapshot_json, []);
    return {
      id: `acad-${row.course_id}`,
      courseId: Number(row.course_id),
      approvedVersionId: Number(row.version_id),
      versionNumber: Number(row.version_number),
      slug: String(row.slug),
      title: String(row.title),
      category: String(row.category),
      shortDescription: String(row.short_description),
      summary: String(row.summary),
      learningObjectives: safeJsonParse<string[]>(row.learning_objectives_json, []),
      instructorName: `${String(row.instructor_first_name || "")} ${String(
        row.instructor_last_name || ""
      )}`.trim(),
      level: row.level as CourseLevel,
      language: String(row.language),
      duration: String(row.duration),
      artworkVariant: row.artwork_variant as CourseArtworkVariant,
      coverImageUrl: (row.cover_image_url || row.course_cover_image_url)
        ? String(row.cover_image_url || row.course_cover_image_url)
        : null,
      price: Number(row.price),
      phasesCount: snapshot.length,
      status: "Active" as const,
    };
  });
}

export async function getPublicCatalogueCourseBySlug(slug: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       c.id AS course_id,
       c.slug,
       c.cover_image_url AS course_cover_image_url,
       v.id AS version_id,
       v.version_number,
       v.title,
       v.category,
       v.short_description,
       v.summary,
       v.learning_objectives_json,
       v.level,
       v.language,
       v.duration,
       v.artwork_variant,
       v.price,
       v.curriculum_snapshot_json,
       u.first_name AS instructor_first_name,
       u.last_name AS instructor_last_name
     FROM academy_courses c
     JOIN academy_course_versions v ON c.approved_version_id = v.id
     JOIN users u ON c.instructor_id = u.id
     WHERE c.slug = ? AND c.status = 'active' AND v.moderation_status = 'approved'
     LIMIT 1`,
    [slug]
  );

  if (rows.length === 0) return null;
  const row = rows[0];
  const snapshot = safeJsonParse<AcademyPhaseRecord[]>(row.curriculum_snapshot_json, []);

  // Public overview exposes phase/topic structure & titles without private storage keys
  const publicPhases = snapshot.map((p) => ({
    phaseNumber: p.phaseNumber,
    title: p.title,
    shortDescription: p.shortDescription,
    iconKey: p.iconKey,
    coverImageUrl: p.coverImageUrl ?? null,
    topicsCount: Array.isArray(p.topics) ? p.topics.length : 0,
  }));

  return {
    id: `acad-${row.course_id}`,
    courseId: Number(row.course_id),
    approvedVersionId: Number(row.version_id),
    versionNumber: Number(row.version_number),
    slug: String(row.slug),
    title: String(row.title),
    category: String(row.category),
    shortDescription: String(row.short_description),
    summary: String(row.summary),
    learningObjectives: safeJsonParse<string[]>(row.learning_objectives_json, []),
    instructorName: `${String(row.instructor_first_name || "")} ${String(
      row.instructor_last_name || ""
    )}`.trim(),
    level: row.level as CourseLevel,
    language: String(row.language),
    duration: String(row.duration),
    artworkVariant: row.artwork_variant as CourseArtworkVariant,
    coverImageUrl: (row.cover_image_url || row.course_cover_image_url)
      ? String(row.cover_image_url || row.course_cover_image_url)
      : null,
    price: Number(row.price),
    phasesCount: publicPhases.length,
    phases: publicPhases,
    status: "Active" as const,
  };
}
