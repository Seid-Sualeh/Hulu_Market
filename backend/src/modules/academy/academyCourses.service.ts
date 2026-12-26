import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { getStorageAdapter } from "../../shared/storage/storage.service.js";
import { recordFailedCleanup } from "../../shared/storage/storageCleanup.service.js";
import { AcademyServiceError } from "./academy.service.js";
import {
  ACADEMY_EXPERTISE_CATEGORIES,
  ACADEMY_OTHER_CATEGORY,
  COURSE_ARTWORK_VARIANTS,
  PHASE_ICON_KEYS,
  type AcademyCourseRecord,
  type AcademyLearningResourceRecord,
  type AcademyPhaseRecord,
  type AcademyTopicRecord,
  type AcademyVideoRecord,
  type CourseArtworkVariant,
  type CourseLevel,
  type CourseStatus,
  type PhaseIconKey,
} from "./academy.types.js";
import {
  validateAcademyResourceFile,
  validateAndNormalizeYouTubeUrl,
} from "./academyResourceValidator.service.js";

const VALID_CATEGORIES = new Set<string>(ACADEMY_EXPERTISE_CATEGORIES);
const VALID_LEVELS = new Set<string>(["Beginner", "Intermediate", "Advanced"]);
const VALID_ARTWORK = new Set<string>(COURSE_ARTWORK_VARIANTS);
const VALID_ICON_KEYS = new Set<string>(PHASE_ICON_KEYS);
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

async function writeCourseAuditLog(
  conn: PoolConnection,
  params: {
    actorId: number;
    action: string;
    targetType:
      | "academy_course"
      | "academy_phase"
      | "academy_topic"
      | "academy_video"
      | "academy_learning_resource";
    targetId: number;
    targetUserId: number;
    note?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await conn.query(
    `INSERT INTO academy_audit_logs (
      actor_id, actor_role, action, target_type, target_id, target_user_id, note, metadata_json
    ) VALUES (?, 'user', ?, ?, ?, ?, ?, ?)`,
    [
      params.actorId,
      params.action,
      params.targetType,
      params.targetId,
      params.targetUserId,
      params.note ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
}

function mapCourseRow(row: RowDataPacket): AcademyCourseRecord {
  return {
    id: Number(row.id),
    instructorId: Number(row.instructor_id),
    title: String(row.title || ""),
    slug: String(row.slug || ""),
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
    ownershipDeclared: Boolean(row.ownership_declared),
    declaredAt: row.declared_at ? new Date(row.declared_at).toISOString() : null,
    status: row.status as CourseStatus,
    currentVersion: Number(row.current_version || 1),
    approvedVersionId: row.approved_version_id ? Number(row.approved_version_id) : null,
    hasEditableUpdateDraft: Boolean(row.has_editable_update_draft),
    hasPendingSubmission: Boolean(row.has_pending_submission),
    latestRejectionReason: row.latest_rejection_reason
      ? String(row.latest_rejection_reason)
      : null,
    phasesCount: row.phases_count !== undefined ? Number(row.phases_count) : undefined,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapResourceRow(row: RowDataPacket): AcademyLearningResourceRecord {
  // Never expose private storage_key to responses
  return {
    id: Number(row.id),
    courseId: Number(row.course_id),
    topicId: Number(row.topic_id),
    title: String(row.title || ""),
    originalFilename: String(row.original_filename || ""),
    fileFormat: String(row.file_format || ""),
    mimeType: String(row.mime_type || ""),
    fileSizeBytes: Number(row.file_size_bytes),
    resourceNumber: Number(row.resource_number || row.id),
    checksumSha256: String(row.checksum_sha256 || ""),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapVideoRow(row: RowDataPacket): AcademyVideoRecord {
  return {
    id: Number(row.id),
    courseId: Number(row.course_id),
    topicId: Number(row.topic_id),
    videoNumber: Number(row.video_number),
    title: String(row.title || ""),
    description: row.description ? String(row.description) : null,
    url: String(row.youtube_url || ""),
    youtubeVideoId: String(row.youtube_video_id || ""),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function validateCoverImageUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.length > 500 || trimmed.includes("..") || trimmed.toLowerCase().includes("/uploads/private")) {
    throw new AcademyServiceError(400, "Invalid or unsafe cover image URL.");
  }
  if (trimmed.startsWith("/uploads/public/")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new AcademyServiceError(400, "Cover image URL must use http:// or https://.");
    }
    return parsed.href;
  } catch (err) {
    if (err instanceof AcademyServiceError) throw err;
    throw new AcademyServiceError(400, "Cover image URL must be a valid uploaded image URL.");
  }
}

export async function assertInstructorOwnsCoverImage(
  instructorId: number,
  publicUrl: string
): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
     FROM academy_cover_image_uploads
     WHERE instructor_id = ? AND public_url = ?
     LIMIT 1`,
    [instructorId, publicUrl]
  );
  if (rows.length === 0) {
    throw new AcademyServiceError(
      403,
      "This cover image was not uploaded by your instructor account. Upload your own image to continue."
    );
  }
}

function validateCoursePayload(raw: Record<string, unknown>, isCreate: boolean) {
  const title = stripHtml(String(raw.title || ""));
  if (title.length < 4 || title.length > 200) {
    throw new AcademyServiceError(400, "Course title must be between 4 and 200 characters.");
  }

  const rawSlug = raw.slug ? String(raw.slug) : title;
  const slug = normalizeSlug(rawSlug);
  if (!slug || slug.length < 3 || !SLUG_REGEX.test(slug)) {
    throw new AcademyServiceError(400, "Course slug must be a valid URL-friendly identifier.");
  }

  const category = stripHtml(String(raw.category || ""));
  if (
    category === ACADEMY_OTHER_CATEGORY ||
    (!VALID_CATEGORIES.has(category) && (category.length < 2 || category.length > 80))
  ) {
    throw new AcademyServiceError(400, `Unsupported Academy course category: ${category}`);
  }

  const shortDescription = stripHtml(String(raw.shortDescription || ""));
  if (shortDescription.length < 15 || shortDescription.length > 500) {
    throw new AcademyServiceError(
      400,
      "Short description must be between 15 and 500 characters."
    );
  }

  const summary = stripHtml(String(raw.summary || ""));
  if (summary.length < 20 || summary.length > 3000) {
    throw new AcademyServiceError(400, "Course summary must be between 20 and 3000 characters.");
  }

  const objectivesRaw = Array.isArray(raw.learningObjectives) ? raw.learningObjectives : [];
  const learningObjectives = objectivesRaw
    .map((o) => stripHtml(String(o)))
    .filter((o) => o.length >= 3)
    .slice(0, 12);
  if (learningObjectives.length === 0) {
    throw new AcademyServiceError(400, "Provide at least one learning objective.");
  }

  const level = stripHtml(String(raw.level || "Beginner"));
  if (!VALID_LEVELS.has(level)) {
    throw new AcademyServiceError(400, "Course level must be Beginner, Intermediate, or Advanced.");
  }

  const language = stripHtml(String(raw.language || ""));
  if (language.length < 2 || language.length > 80) {
    throw new AcademyServiceError(400, "Course language must be between 2 and 80 characters.");
  }

  const duration = stripHtml(String(raw.duration || ""));
  if (duration.length < 2 || duration.length > 80) {
    throw new AcademyServiceError(400, "Course duration must be between 2 and 80 characters.");
  }

  const artworkVariant = stripHtml(String(raw.artworkVariant || "web"));
  if (!VALID_ARTWORK.has(artworkVariant)) {
    throw new AcademyServiceError(400, "Invalid artwork variant.");
  }

  const price = Number(raw.price);
  if (!Number.isFinite(price) || price <= 0 || price > 1000000) {
    throw new AcademyServiceError(400, "Course price must be a finite number greater than 0.");
  }

  if (isCreate && raw.ownershipDeclared !== true) {
    throw new AcademyServiceError(
      400,
      "You must confirm the course content ownership declaration."
    );
  }

  const coverImageUrl = validateCoverImageUrl(raw.coverImageUrl);
  if (isCreate && !coverImageUrl) {
    throw new AcademyServiceError(400, "A course cover image is required before saving the course.");
  }

  return {
    title,
    slug,
    category,
    shortDescription,
    summary,
    learningObjectives,
    level: level as CourseLevel,
    language,
    duration,
    artworkVariant: artworkVariant as CourseArtworkVariant,
    coverImageUrl,
    price: Math.round(price * 100) / 100,
  };
}

async function assertOwnedCourseForUpdate(
  conn: PoolConnection,
  courseId: number,
  instructorId: number,
  allowedStatuses: CourseStatus[] = ["draft", "rejected", "active"]
): Promise<RowDataPacket> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT * FROM academy_courses WHERE id = ? LIMIT 1 FOR UPDATE",
    [courseId]
  );
  if (rows.length === 0) {
    throw new AcademyServiceError(404, "Course not found.");
  }
  const course = rows[0];
  if (Number(course.instructor_id) !== instructorId) {
    throw new AcademyServiceError(403, "Access denied. You do not own this course.");
  }
  if (!allowedStatuses.includes(course.status as CourseStatus)) {
    throw new AcademyServiceError(
      409,
      `Course cannot be modified in '${course.status}' status.`
    );
  }
  if (course.status === "active") {
    const [pendingRows] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM academy_course_versions
       WHERE course_id = ? AND moderation_status = 'pending_review'
       LIMIT 1 FOR UPDATE`,
      [courseId]
    );
    if (pendingRows.length > 0) {
      throw new AcademyServiceError(409, "Course updates cannot be edited while a submission is pending review.");
    }
    const [draftRows] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM academy_course_versions
       WHERE course_id = ? AND moderation_status = 'draft'
       ORDER BY version_number DESC LIMIT 1 FOR UPDATE`,
      [courseId]
    );
    if (draftRows.length === 0) {
      throw new AcademyServiceError(409, "Start an editable course update draft before changing this course.");
    }
  }
  return course;
}

// ============================================================================
// COURSE CRUD (Always starts as 'draft', never auto-publishes)
// ============================================================================

export async function createDraftCourse(
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyCourseRecord> {
  const clean = validateCoursePayload(rawBody, true);
  if (!clean.coverImageUrl) {
    throw new AcademyServiceError(400, "A course cover image is required before saving the course.");
  }
  await assertInstructorOwnsCoverImage(instructorId, clean.coverImageUrl);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [dupSlug] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_courses WHERE slug = ? LIMIT 1",
      [clean.slug]
    );
    if (dupSlug.length > 0) {
      await conn.rollback();
      throw new AcademyServiceError(409, "A course with this slug already exists.");
    }

    // Force status = 'draft' regardless of any client-supplied status
    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_courses (
        instructor_id, title, slug, category, short_description, summary,
        learning_objectives_json, level, language, duration, artwork_variant, cover_image_url,
        price, ownership_declared, declared_at, status, current_version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, NOW(), 'draft', 1)`,
      [
        instructorId,
        clean.title,
        clean.slug,
        clean.category,
        clean.shortDescription,
        clean.summary,
        JSON.stringify(clean.learningObjectives),
        clean.level,
        clean.language,
        clean.duration,
        clean.artworkVariant,
        clean.coverImageUrl,
        clean.price,
      ]
    );

    const courseId = res.insertId;
    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "course_draft_created",
      targetType: "academy_course",
      targetId: courseId,
      targetUserId: instructorId,
      metadata: { slug: clean.slug, category: clean.category },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1",
      [courseId]
    );

    await conn.commit();
    return mapCourseRow(rows[0]);
  } catch (err: unknown) {
    try {
      await conn.rollback();
    } catch {}
    if (err instanceof AcademyServiceError) throw err;
    if ((err as { code?: string })?.code === "ER_DUP_ENTRY") {
      throw new AcademyServiceError(409, "A course with this slug already exists.");
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function listInstructorCourses(instructorId: number): Promise<AcademyCourseRecord[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT c.*, COUNT(p.id) AS phases_count,
       EXISTS (
         SELECT 1 FROM academy_course_versions v
         WHERE v.course_id = c.id AND v.moderation_status = 'draft'
       ) AS has_editable_update_draft,
       EXISTS (
         SELECT 1 FROM academy_course_versions v
         WHERE v.course_id = c.id AND v.moderation_status = 'pending_review'
       ) AS has_pending_submission
     FROM academy_courses c
     LEFT JOIN academy_phases p ON p.course_id = c.id AND p.is_archived = FALSE
     WHERE c.instructor_id = ?
     GROUP BY c.id
     ORDER BY c.updated_at DESC, c.id DESC`,
    [instructorId]
  );
  return rows.map(mapCourseRow);
}

export async function getOwnedCourseDetails(
  courseId: number,
  instructorId: number
): Promise<AcademyCourseRecord> {
  const [courseRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_courses WHERE id = ? LIMIT 1",
    [courseId]
  );
  if (courseRows.length === 0) {
    throw new AcademyServiceError(404, "Course not found.");
  }
  const course = mapCourseRow(courseRows[0]);
  if (course.instructorId !== instructorId) {
    throw new AcademyServiceError(403, "Access denied. You do not own this course.");
  }
  const [versionStateRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       EXISTS (
         SELECT 1 FROM academy_course_versions
         WHERE course_id = ? AND moderation_status = 'draft'
       ) AS has_editable_update_draft,
       EXISTS (
         SELECT 1 FROM academy_course_versions
         WHERE course_id = ? AND moderation_status = 'pending_review'
       ) AS has_pending_submission`,
    [courseId, courseId]
  );
  course.hasEditableUpdateDraft = Boolean(versionStateRows[0]?.has_editable_update_draft);
  course.hasPendingSubmission = Boolean(versionStateRows[0]?.has_pending_submission);

  const [phaseRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_phases WHERE course_id = ? AND is_archived = FALSE ORDER BY phase_number ASC, id ASC",
    [courseId]
  );
  const [topicRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_topics WHERE course_id = ? AND is_archived = FALSE ORDER BY topic_number ASC, id ASC",
    [courseId]
  );
  const [videoRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_videos WHERE course_id = ? ORDER BY video_number ASC, id ASC",
    [courseId]
  );
  const [resourceRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_learning_resources WHERE course_id = ? AND is_archived = FALSE ORDER BY topic_id ASC, resource_number ASC, id ASC",
    [courseId]
  );

  const videosByTopic = new Map<number, AcademyVideoRecord[]>();
  for (const r of videoRows) {
    const v = mapVideoRow(r);
    const list = videosByTopic.get(v.topicId) ?? [];
    list.push(v);
    videosByTopic.set(v.topicId, list);
  }

  const resourcesByTopic = new Map<number, AcademyLearningResourceRecord[]>();
  for (const r of resourceRows) {
    const res = mapResourceRow(r);
    const list = resourcesByTopic.get(res.topicId) ?? [];
    list.push(res);
    resourcesByTopic.set(res.topicId, list);
  }

  const topicsByPhase = new Map<number, AcademyTopicRecord[]>();
  for (const r of topicRows) {
    const topicId = Number(r.id);
    const phaseId = Number(r.phase_id);
    const t: AcademyTopicRecord = {
      id: topicId,
      courseId: Number(r.course_id),
      phaseId,
      topicNumber: Number(r.topic_number),
      title: String(r.title || ""),
      description: r.description ? String(r.description) : null,
      videos: videosByTopic.get(topicId) ?? [],
      resources: resourcesByTopic.get(topicId) ?? [],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
    const list = topicsByPhase.get(phaseId) ?? [];
    list.push(t);
    topicsByPhase.set(phaseId, list);
  }

  const phases: AcademyPhaseRecord[] = phaseRows.map((r) => {
    const phaseId = Number(r.id);
    return {
      id: phaseId,
      courseId: Number(r.course_id),
      phaseNumber: Number(r.phase_number),
      title: String(r.title || ""),
      shortDescription: String(r.short_description || ""),
      iconKey: r.icon_key as PhaseIconKey,
      coverImageUrl: r.cover_image_url ? String(r.cover_image_url) : null,
      topics: topicsByPhase.get(phaseId) ?? [],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  });

  course.phasesCount = phases.length;
  course.phases = phases;
  return course;
}

export async function updateDraftCourse(
  courseId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyCourseRecord> {
  const clean = validateCoursePayload(rawBody, false);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const existingCourse = await assertOwnedCourseForUpdate(
      conn,
      courseId,
      instructorId,
      ["draft", "rejected", "active"]
    );
    const existingCoverImageUrl = existingCourse.cover_image_url
      ? String(existingCourse.cover_image_url)
      : null;
    const nextCoverImageUrl = clean.coverImageUrl ?? existingCoverImageUrl;
    if (!nextCoverImageUrl) {
      throw new AcademyServiceError(
        400,
        "A course cover image is required before saving the course."
      );
    }
    if (clean.coverImageUrl && clean.coverImageUrl !== existingCoverImageUrl) {
      await assertInstructorOwnsCoverImage(instructorId, clean.coverImageUrl);
    }

    let slug = clean.slug;
    let learningObjectives = clean.learningObjectives;
    if (existingCourse.status === "active") {
      slug = String(existingCourse.slug);
      const approvedVersionId = Number(existingCourse.approved_version_id);
      const [approvedRows] = await conn.query<RowDataPacket[]>(
        "SELECT learning_objectives_json FROM academy_course_versions WHERE id = ? AND course_id = ? LIMIT 1",
        [approvedVersionId, courseId]
      );
      if (approvedRows.length === 0) {
        throw new AcademyServiceError(409, "The approved course objectives could not be loaded.");
      }
      const approvedObjectives = safeJsonParse<string[]>(
        approvedRows[0].learning_objectives_json,
        []
      );
      if (JSON.stringify(clean.learningObjectives) !== JSON.stringify(approvedObjectives)) {
        throw new AcademyServiceError(
          400,
          "A course update must preserve its approved learning objectives. Create a separate course for distinct objectives and outcomes."
        );
      }
      learningObjectives = approvedObjectives;
    } else {
      const [dupSlug] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM academy_courses WHERE slug = ? AND id <> ? LIMIT 1",
        [slug, courseId]
      );
      if (dupSlug.length > 0) {
        await conn.rollback();
        throw new AcademyServiceError(409, "Another course already uses this slug.");
      }
    }

    // The mutable course rows are the working copy; approved versions remain immutable snapshots.
    await conn.query(
      `UPDATE academy_courses
       SET title = ?, slug = ?, category = ?, short_description = ?, summary = ?,
           learning_objectives_json = ?, level = ?, language = ?, duration = ?,
           artwork_variant = ?, cover_image_url = COALESCE(?, cover_image_url), price = ?
       WHERE id = ?`,
      [
        clean.title,
        slug,
        clean.category,
        clean.shortDescription,
        clean.summary,
        JSON.stringify(learningObjectives),
        clean.level,
        clean.language,
        clean.duration,
        clean.artworkVariant,
        nextCoverImageUrl,
        clean.price,
        courseId,
      ]
    );

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "course_draft_updated",
      targetType: "academy_course",
      targetId: courseId,
      targetUserId: instructorId,
      metadata: { slug: clean.slug },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_courses WHERE id = ? LIMIT 1",
      [courseId]
    );
    await conn.commit();
    return mapCourseRow(rows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteDraftCourse(
  courseId: number,
  instructorId: number
): Promise<void> {
  const conn = await pool.getConnection();
  const storageKeysToDelete: string[] = [];

  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId, ["draft"]);

    const [resRows] = await conn.query<RowDataPacket[]>(
      "SELECT storage_key FROM academy_learning_resources WHERE course_id = ?",
      [courseId]
    );
    for (const r of resRows) {
      if (r.storage_key) storageKeysToDelete.push(String(r.storage_key));
    }

    await conn.query("DELETE FROM academy_learning_resources WHERE course_id = ?", [courseId]);
    await conn.query("DELETE FROM academy_videos WHERE course_id = ?", [courseId]);
    await conn.query("DELETE FROM academy_topics WHERE course_id = ?", [courseId]);
    await conn.query("DELETE FROM academy_phases WHERE course_id = ?", [courseId]);
    await conn.query("DELETE FROM academy_courses WHERE id = ?", [courseId]);

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "course_draft_deleted",
      targetType: "academy_course",
      targetId: courseId,
      targetUserId: instructorId,
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }

  // Clean up private storage objects after DB commit
  if (storageKeysToDelete.length > 0) {
    const storage = getStorageAdapter();
    for (const key of storageKeysToDelete) {
      try {
        await storage.deleteObject(key);
      } catch (storageErr) {
        await recordFailedCleanup(key, courseId, (storageErr as Error).message);
      }
    }
  }
}

// ============================================================================
// PHASES MANAGEMENT
// ============================================================================

export async function createPhase(
  courseId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyPhaseRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Phase title must be between 3 and 200 characters.");
  }
  const shortDescription = stripHtml(String(rawBody.shortDescription || ""));
  if (shortDescription.length < 5 || shortDescription.length > 1000) {
    throw new AcademyServiceError(
      400,
      "Phase short description must be between 5 and 1000 characters."
    );
  }
  const iconKey = stripHtml(String(rawBody.iconKey || "code"));
  if (!VALID_ICON_KEYS.has(iconKey)) {
    throw new AcademyServiceError(400, "Invalid phase icon key.");
  }
  const coverImageUrl = validateCoverImageUrl(rawBody.coverImageUrl);
  if (!coverImageUrl) {
    throw new AcademyServiceError(400, "A phase cover image is required before saving the phase.");
  }
  await assertInstructorOwnsCoverImage(instructorId, coverImageUrl);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [maxRows] = await conn.query<RowDataPacket[]>(
      "SELECT COALESCE(MAX(phase_number), 0) AS max_num FROM academy_phases WHERE course_id = ? AND is_archived = FALSE FOR UPDATE",
      [courseId]
    );
    const nextNum = Number(maxRows[0].max_num) + 1;

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_phases (course_id, phase_number, title, short_description, icon_key, cover_image_url)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [courseId, nextNum, title, shortDescription, iconKey, coverImageUrl]
    );

    const phaseId = res.insertId;
    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "phase_created",
      targetType: "academy_phase",
      targetId: phaseId,
      targetUserId: instructorId,
      metadata: { courseId, phaseNumber: nextNum },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_phases WHERE id = ? LIMIT 1",
      [phaseId]
    );
    await conn.commit();

    return {
      id: Number(rows[0].id),
      courseId,
      phaseNumber: Number(rows[0].phase_number),
      title: String(rows[0].title),
      shortDescription: String(rows[0].short_description),
      iconKey: rows[0].icon_key as PhaseIconKey,
      coverImageUrl: rows[0].cover_image_url ? String(rows[0].cover_image_url) : null,
      topics: [],
      createdAt: new Date(rows[0].created_at).toISOString(),
      updatedAt: new Date(rows[0].updated_at).toISOString(),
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

export async function updatePhase(
  courseId: number,
  phaseId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyPhaseRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Phase title must be between 3 and 200 characters.");
  }
  const shortDescription = stripHtml(String(rawBody.shortDescription || ""));
  if (shortDescription.length < 5 || shortDescription.length > 1000) {
    throw new AcademyServiceError(
      400,
      "Phase short description must be between 5 and 1000 characters."
    );
  }
  const iconKey = stripHtml(String(rawBody.iconKey || "code"));
  if (!VALID_ICON_KEYS.has(iconKey)) {
    throw new AcademyServiceError(400, "Invalid phase icon key.");
  }
  const requestedCoverImageUrl = validateCoverImageUrl(rawBody.coverImageUrl);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [pRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_phases WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [phaseId, courseId]
    );
    if (pRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Phase not found in this course.");
    }
    const existingCoverImageUrl = pRows[0].cover_image_url
      ? String(pRows[0].cover_image_url)
      : null;
    const coverImageUrl = requestedCoverImageUrl ?? existingCoverImageUrl;
    if (!coverImageUrl) {
      throw new AcademyServiceError(
        400,
        "A phase cover image is required before saving the phase."
      );
    }
    if (requestedCoverImageUrl && requestedCoverImageUrl !== existingCoverImageUrl) {
      await assertInstructorOwnsCoverImage(instructorId, requestedCoverImageUrl);
    }

    await conn.query(
      "UPDATE academy_phases SET title = ?, short_description = ?, icon_key = ?, cover_image_url = ? WHERE id = ?",
      [title, shortDescription, iconKey, coverImageUrl, phaseId]
    );

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "phase_updated",
      targetType: "academy_phase",
      targetId: phaseId,
      targetUserId: instructorId,
      metadata: { courseId },
    });

    const [updated] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_phases WHERE id = ? LIMIT 1",
      [phaseId]
    );
    await conn.commit();

    return {
      id: Number(updated[0].id),
      courseId,
      phaseNumber: Number(updated[0].phase_number),
      title: String(updated[0].title),
      shortDescription: String(updated[0].short_description),
      iconKey: updated[0].icon_key as PhaseIconKey,
      coverImageUrl: updated[0].cover_image_url ? String(updated[0].cover_image_url) : null,
      topics: [],
      createdAt: new Date(updated[0].created_at).toISOString(),
      updatedAt: new Date(updated[0].updated_at).toISOString(),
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

export async function reorderPhases(
  courseId: number,
  instructorId: number,
  orderedPhaseIds: number[]
): Promise<void> {
  if (!Array.isArray(orderedPhaseIds) || orderedPhaseIds.length === 0) {
    throw new AcademyServiceError(400, "orderedPhaseIds must be a non-empty array.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_phases WHERE course_id = ? AND is_archived = FALSE FOR UPDATE",
      [courseId]
    );
    const existingIds = existingRows.map((r) => Number(r.id));
    const uniqueInput = Array.from(new Set(orderedPhaseIds.map(Number)));
    if (
      uniqueInput.length !== existingIds.length ||
      !existingIds.every((id) => uniqueInput.includes(id))
    ) {
      await conn.rollback();
      throw new AcademyServiceError(
        400,
        "orderedPhaseIds must contain every phase ID belonging to this course."
      );
    }

    await conn.query("UPDATE academy_phases SET phase_number = phase_number + 100000 WHERE course_id = ? AND is_archived = FALSE", [
      courseId,
    ]);
    for (let i = 0; i < uniqueInput.length; i++) {
      await conn.query("UPDATE academy_phases SET phase_number = ? WHERE id = ? AND course_id = ?", [
        i + 1,
        uniqueInput[i],
        courseId,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "phases_reordered",
      targetType: "academy_course",
      targetId: courseId,
      targetUserId: instructorId,
      metadata: { orderedPhaseIds: uniqueInput },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function deletePhase(
  courseId: number,
  phaseId: number,
  instructorId: number
): Promise<void> {
  const conn = await pool.getConnection();
  const storageKeysToDelete: string[] = [];

  try {
    await conn.beginTransaction();
    const course = await assertOwnedCourseForUpdate(conn, courseId, instructorId);
    const [pRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, phase_number FROM academy_phases WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [phaseId, courseId]
    );
    if (pRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Phase not found in this course.");
    }

    const [topicRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_topics WHERE phase_id = ? AND is_archived = FALSE",
      [phaseId]
    );
    const topicIds = topicRows.map((r) => Number(r.id));
    if (course.approved_version_id) {
      await conn.query(
        "UPDATE academy_phases SET is_archived = TRUE, phase_number = -id WHERE id = ?",
        [phaseId]
      );
      if (topicIds.length > 0) {
        await conn.query(
          "UPDATE academy_topics SET is_archived = TRUE, topic_number = -id WHERE phase_id = ?",
          [phaseId]
        );
        await conn.query(
          "UPDATE academy_learning_resources SET is_archived = TRUE, resource_number = -id WHERE topic_id IN (?)",
          [topicIds]
        );
        await conn.query("DELETE FROM academy_videos WHERE topic_id IN (?)", [topicIds]);
      }
    } else {
      if (topicIds.length > 0) {
        const [resRows] = await conn.query<RowDataPacket[]>(
          "SELECT storage_key FROM academy_learning_resources WHERE topic_id IN (?)",
          [topicIds]
        );
        for (const r of resRows) {
          if (r.storage_key) storageKeysToDelete.push(String(r.storage_key));
        }
        await conn.query("DELETE FROM academy_learning_resources WHERE topic_id IN (?)", [topicIds]);
        await conn.query("DELETE FROM academy_videos WHERE topic_id IN (?)", [topicIds]);
        await conn.query("DELETE FROM academy_topics WHERE phase_id = ?", [phaseId]);
      }
      await conn.query("DELETE FROM academy_phases WHERE id = ?", [phaseId]);
    }

    // Compact remaining phase_number sequence 1..N
    const [remaining] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_phases WHERE course_id = ? AND is_archived = FALSE ORDER BY phase_number ASC, id ASC",
      [courseId]
    );
    await conn.query("UPDATE academy_phases SET phase_number = phase_number + 100000 WHERE course_id = ? AND is_archived = FALSE", [
      courseId,
    ]);
    for (let i = 0; i < remaining.length; i++) {
      await conn.query("UPDATE academy_phases SET phase_number = ? WHERE id = ?", [
        i + 1,
        remaining[i].id,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "phase_deleted",
      targetType: "academy_phase",
      targetId: phaseId,
      targetUserId: instructorId,
      metadata: { courseId },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }

  if (storageKeysToDelete.length > 0) {
    const storage = getStorageAdapter();
    for (const key of storageKeysToDelete) {
      try {
        await storage.deleteObject(key);
      } catch (storageErr) {
        await recordFailedCleanup(key, courseId, (storageErr as Error).message);
      }
    }
  }
}

// ============================================================================
// TOPICS MANAGEMENT
// ============================================================================

export async function createTopic(
  courseId: number,
  phaseId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyTopicRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Topic title must be between 3 and 200 characters.");
  }
  const description =
    rawBody.description !== undefined && rawBody.description !== null
      ? stripHtml(String(rawBody.description)).slice(0, 1500) || null
      : null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [pRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_phases WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [phaseId, courseId]
    );
    if (pRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Phase not found in this course.");
    }

    const [maxRows] = await conn.query<RowDataPacket[]>(
      "SELECT COALESCE(MAX(topic_number), 0) AS max_num FROM academy_topics WHERE phase_id = ? AND is_archived = FALSE FOR UPDATE",
      [phaseId]
    );
    const nextNum = Number(maxRows[0].max_num) + 1;

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_topics (course_id, phase_id, topic_number, title, description)
       VALUES (?, ?, ?, ?, ?)`,
      [courseId, phaseId, nextNum, title, description]
    );

    const topicId = res.insertId;
    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "topic_created",
      targetType: "academy_topic",
      targetId: topicId,
      targetUserId: instructorId,
      metadata: { courseId, phaseId, topicNumber: nextNum },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_topics WHERE id = ? LIMIT 1",
      [topicId]
    );
    await conn.commit();

    return {
      id: Number(rows[0].id),
      courseId,
      phaseId,
      topicNumber: Number(rows[0].topic_number),
      title: String(rows[0].title),
      description: rows[0].description ? String(rows[0].description) : null,
      videos: [],
      resources: [],
      createdAt: new Date(rows[0].created_at).toISOString(),
      updatedAt: new Date(rows[0].updated_at).toISOString(),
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

export async function updateTopic(
  courseId: number,
  topicId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyTopicRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Topic title must be between 3 and 200 characters.");
  }
  const description =
    rawBody.description !== undefined && rawBody.description !== null
      ? stripHtml(String(rawBody.description)).slice(0, 1500) || null
      : null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [tRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_topics WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [topicId, courseId]
    );
    if (tRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Topic not found in this course.");
    }

    await conn.query("UPDATE academy_topics SET title = ?, description = ? WHERE id = ?", [
      title,
      description,
      topicId,
    ]);

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "topic_updated",
      targetType: "academy_topic",
      targetId: topicId,
      targetUserId: instructorId,
      metadata: { courseId },
    });

    const [updated] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_topics WHERE id = ? LIMIT 1",
      [topicId]
    );
    await conn.commit();

    return {
      id: Number(updated[0].id),
      courseId,
      phaseId: Number(updated[0].phase_id),
      topicNumber: Number(updated[0].topic_number),
      title: String(updated[0].title),
      description: updated[0].description ? String(updated[0].description) : null,
      videos: [],
      resources: [],
      createdAt: new Date(updated[0].created_at).toISOString(),
      updatedAt: new Date(updated[0].updated_at).toISOString(),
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

export async function reorderTopics(
  courseId: number,
  phaseId: number,
  instructorId: number,
  orderedTopicIds: number[]
): Promise<void> {
  if (!Array.isArray(orderedTopicIds) || orderedTopicIds.length === 0) {
    throw new AcademyServiceError(400, "orderedTopicIds must be a non-empty array.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_topics WHERE phase_id = ? AND course_id = ? AND is_archived = FALSE FOR UPDATE",
      [phaseId, courseId]
    );
    const existingIds = existingRows.map((r) => Number(r.id));
    const uniqueInput = Array.from(new Set(orderedTopicIds.map(Number)));
    if (
      uniqueInput.length !== existingIds.length ||
      !existingIds.every((id) => uniqueInput.includes(id))
    ) {
      await conn.rollback();
      throw new AcademyServiceError(
        400,
        "orderedTopicIds must contain every topic ID belonging to this phase."
      );
    }

    await conn.query("UPDATE academy_topics SET topic_number = topic_number + 100000 WHERE phase_id = ? AND is_archived = FALSE", [
      phaseId,
    ]);
    for (let i = 0; i < uniqueInput.length; i++) {
      await conn.query("UPDATE academy_topics SET topic_number = ? WHERE id = ? AND phase_id = ?", [
        i + 1,
        uniqueInput[i],
        phaseId,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "topics_reordered",
      targetType: "academy_phase",
      targetId: phaseId,
      targetUserId: instructorId,
      metadata: { courseId, orderedTopicIds: uniqueInput },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteTopic(
  courseId: number,
  topicId: number,
  instructorId: number
): Promise<void> {
  const conn = await pool.getConnection();
  const storageKeysToDelete: string[] = [];

  try {
    await conn.beginTransaction();
    const course = await assertOwnedCourseForUpdate(conn, courseId, instructorId);
    const [tRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, phase_id FROM academy_topics WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [topicId, courseId]
    );
    if (tRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Topic not found in this course.");
    }
    const phaseId = Number(tRows[0].phase_id);

    if (course.approved_version_id) {
      await conn.query(
        "UPDATE academy_topics SET is_archived = TRUE, topic_number = -id WHERE id = ?",
        [topicId]
      );
      await conn.query(
        "UPDATE academy_learning_resources SET is_archived = TRUE, resource_number = -id WHERE topic_id = ?",
        [topicId]
      );
      await conn.query("DELETE FROM academy_videos WHERE topic_id = ?", [topicId]);
    } else {
      const [resRows] = await conn.query<RowDataPacket[]>(
        "SELECT storage_key FROM academy_learning_resources WHERE topic_id = ?",
        [topicId]
      );
      for (const r of resRows) {
        if (r.storage_key) storageKeysToDelete.push(String(r.storage_key));
      }
      await conn.query("DELETE FROM academy_learning_resources WHERE topic_id = ?", [topicId]);
      await conn.query("DELETE FROM academy_videos WHERE topic_id = ?", [topicId]);
      await conn.query("DELETE FROM academy_topics WHERE id = ?", [topicId]);
    }

    const [remaining] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_topics WHERE phase_id = ? AND is_archived = FALSE ORDER BY topic_number ASC, id ASC",
      [phaseId]
    );
    await conn.query("UPDATE academy_topics SET topic_number = topic_number + 100000 WHERE phase_id = ? AND is_archived = FALSE", [
      phaseId,
    ]);
    for (let i = 0; i < remaining.length; i++) {
      await conn.query("UPDATE academy_topics SET topic_number = ? WHERE id = ?", [
        i + 1,
        remaining[i].id,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "topic_deleted",
      targetType: "academy_topic",
      targetId: topicId,
      targetUserId: instructorId,
      metadata: { courseId, phaseId },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }

  if (storageKeysToDelete.length > 0) {
    const storage = getStorageAdapter();
    for (const key of storageKeysToDelete) {
      try {
        await storage.deleteObject(key);
      } catch (storageErr) {
        await recordFailedCleanup(key, courseId, (storageErr as Error).message);
      }
    }
  }
}

// ============================================================================
// YOUTUBE VIDEO LESSONS MANAGEMENT
// ============================================================================

export async function createVideo(
  courseId: number,
  topicId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyVideoRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Video title must be between 3 and 200 characters.");
  }
  const description =
    rawBody.description !== undefined && rawBody.description !== null
      ? stripHtml(String(rawBody.description)).slice(0, 1500) || null
      : null;

  const ytCheck = validateAndNormalizeYouTubeUrl(String(rawBody.url || rawBody.youtubeUrl || ""));
  if (!ytCheck.valid || !ytCheck.videoId || !ytCheck.normalizedUrl) {
    throw new AcademyServiceError(400, ytCheck.error || "Invalid YouTube URL.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [tRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_topics WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [topicId, courseId]
    );
    if (tRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Topic not found in this course.");
    }

    const [maxRows] = await conn.query<RowDataPacket[]>(
      "SELECT COALESCE(MAX(video_number), 0) AS max_num FROM academy_videos WHERE topic_id = ? FOR UPDATE",
      [topicId]
    );
    const nextNum = Number(maxRows[0].max_num) + 1;

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_videos (
        course_id, topic_id, video_number, title, description, youtube_url, youtube_video_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [courseId, topicId, nextNum, title, description, ytCheck.normalizedUrl, ytCheck.videoId]
    );

    const videoId = res.insertId;
    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "video_created",
      targetType: "academy_video",
      targetId: videoId,
      targetUserId: instructorId,
      metadata: { courseId, topicId, youtubeVideoId: ytCheck.videoId },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_videos WHERE id = ? LIMIT 1",
      [videoId]
    );
    await conn.commit();
    return mapVideoRow(rows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function updateVideo(
  courseId: number,
  videoId: number,
  instructorId: number,
  rawBody: Record<string, unknown>
): Promise<AcademyVideoRecord> {
  const title = stripHtml(String(rawBody.title || ""));
  if (title.length < 3 || title.length > 200) {
    throw new AcademyServiceError(400, "Video title must be between 3 and 200 characters.");
  }
  const description =
    rawBody.description !== undefined && rawBody.description !== null
      ? stripHtml(String(rawBody.description)).slice(0, 1500) || null
      : null;

  const ytCheck = validateAndNormalizeYouTubeUrl(String(rawBody.url || rawBody.youtubeUrl || ""));
  if (!ytCheck.valid || !ytCheck.videoId || !ytCheck.normalizedUrl) {
    throw new AcademyServiceError(400, ytCheck.error || "Invalid YouTube URL.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [vRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_videos WHERE id = ? AND course_id = ? LIMIT 1 FOR UPDATE",
      [videoId, courseId]
    );
    if (vRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Video lesson not found in this course.");
    }

    await conn.query(
      `UPDATE academy_videos
       SET title = ?, description = ?, youtube_url = ?, youtube_video_id = ?
       WHERE id = ?`,
      [title, description, ytCheck.normalizedUrl, ytCheck.videoId, videoId]
    );

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "video_updated",
      targetType: "academy_video",
      targetId: videoId,
      targetUserId: instructorId,
      metadata: { courseId, youtubeVideoId: ytCheck.videoId },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_videos WHERE id = ? LIMIT 1",
      [videoId]
    );
    await conn.commit();
    return mapVideoRow(rows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function reorderVideos(
  courseId: number,
  topicId: number,
  instructorId: number,
  orderedVideoIds: number[]
): Promise<void> {
  if (!Array.isArray(orderedVideoIds) || orderedVideoIds.length === 0) {
    throw new AcademyServiceError(400, "orderedVideoIds must be a non-empty array.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_videos WHERE topic_id = ? AND course_id = ? FOR UPDATE",
      [topicId, courseId]
    );
    const existingIds = existingRows.map((r) => Number(r.id));
    const uniqueInput = Array.from(new Set(orderedVideoIds.map(Number)));
    if (
      uniqueInput.length !== existingIds.length ||
      !existingIds.every((id) => uniqueInput.includes(id))
    ) {
      await conn.rollback();
      throw new AcademyServiceError(
        400,
        "orderedVideoIds must contain every video ID belonging to this topic."
      );
    }

    await conn.query("UPDATE academy_videos SET video_number = video_number + 100000 WHERE topic_id = ?", [
      topicId,
    ]);
    for (let i = 0; i < uniqueInput.length; i++) {
      await conn.query("UPDATE academy_videos SET video_number = ? WHERE id = ? AND topic_id = ?", [
        i + 1,
        uniqueInput[i],
        topicId,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "videos_reordered",
      targetType: "academy_topic",
      targetId: topicId,
      targetUserId: instructorId,
      metadata: { courseId, orderedVideoIds: uniqueInput },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteVideo(
  courseId: number,
  videoId: number,
  instructorId: number
): Promise<void> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [vRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, topic_id FROM academy_videos WHERE id = ? AND course_id = ? LIMIT 1 FOR UPDATE",
      [videoId, courseId]
    );
    if (vRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Video lesson not found in this course.");
    }
    const topicId = Number(vRows[0].topic_id);

    await conn.query("DELETE FROM academy_videos WHERE id = ?", [videoId]);

    const [remaining] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_videos WHERE topic_id = ? ORDER BY video_number ASC, id ASC",
      [topicId]
    );
    await conn.query("UPDATE academy_videos SET video_number = video_number + 100000 WHERE topic_id = ?", [
      topicId,
    ]);
    for (let i = 0; i < remaining.length; i++) {
      await conn.query("UPDATE academy_videos SET video_number = ? WHERE id = ?", [
        i + 1,
        remaining[i].id,
      ]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "video_deleted",
      targetType: "academy_video",
      targetId: videoId,
      targetUserId: instructorId,
      metadata: { courseId, topicId },
    });

    await conn.commit();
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
// LEARNING RESOURCES MANAGEMENT (Private Storage, Non-ZIP PDF/DOC/DOCX)
// ============================================================================

export async function uploadLearningResource(params: {
  courseId: number;
  topicId: number;
  instructorId: number;
  replaceResourceId?: number;
  title?: string;
  buffer: Buffer;
  originalFilename: string;
  mimeType?: string;
}): Promise<AcademyLearningResourceRecord> {
  const { courseId, topicId, instructorId, buffer, originalFilename, mimeType } = params;

  const validation = validateAcademyResourceFile(buffer, originalFilename, mimeType);
  if (
    !validation.valid ||
    !validation.detectedFormat ||
    !validation.verifiedMimeType ||
    !validation.sanitizedFilename
  ) {
    throw new AcademyServiceError(400, validation.error || "Invalid learning resource file.");
  }

  const title = stripHtml(params.title || validation.sanitizedFilename).slice(0, 200);
  if (title.length < 2) {
    throw new AcademyServiceError(400, "Resource title must be at least 2 characters.");
  }

  const storage = getStorageAdapter();
  const ext = validation.detectedFormat.toLowerCase();
  let uploadedKey: string | null = null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [tRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM academy_topics WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [topicId, courseId]
    );
    if (tRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Topic not found in this course.");
    }

    let resourceNumber: number;
    if (params.replaceResourceId) {
      const [oldResourceRows] = await conn.query<RowDataPacket[]>(
        "SELECT id, resource_number FROM academy_learning_resources WHERE id = ? AND course_id = ? AND topic_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
        [params.replaceResourceId, courseId, topicId]
      );
      if (oldResourceRows.length === 0) {
        await conn.rollback();
        throw new AcademyServiceError(404, "Learning resource not found in this topic.");
      }
      resourceNumber = Number(oldResourceRows[0].resource_number);
    } else {
      const [maxRows] = await conn.query<RowDataPacket[]>(
        "SELECT COALESCE(MAX(resource_number), 0) AS max_num FROM academy_learning_resources WHERE topic_id = ? AND is_archived = FALSE FOR UPDATE",
        [topicId]
      );
      resourceNumber = Number(maxRows[0].max_num) + 1;
    }

    const putRes = await storage.putObject(buffer, ext);
    uploadedKey = putRes.storageKey;

    if (params.replaceResourceId) {
      await conn.query(
        "UPDATE academy_learning_resources SET is_archived = TRUE, resource_number = -id WHERE id = ?",
        [params.replaceResourceId]
      );
    }

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_learning_resources (
        course_id, topic_id, instructor_id, title, original_filename,
        file_format, mime_type, file_size_bytes, storage_key, checksum_sha256, resource_number
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        courseId,
        topicId,
        instructorId,
        title,
        validation.sanitizedFilename,
        validation.detectedFormat,
        validation.verifiedMimeType,
        putRes.bytesWritten,
        putRes.storageKey,
        putRes.checksumSha256,
        resourceNumber,
      ]
    );

    const resourceId = res.insertId;
    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "learning_resource_uploaded",
      targetType: "academy_learning_resource",
      targetId: resourceId,
      targetUserId: instructorId,
      metadata: {
        courseId,
        replacedResourceId: params.replaceResourceId ?? null,
        topicId,
        fileFormat: validation.detectedFormat,
        fileSizeBytes: putRes.bytesWritten,
      },
    });

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_learning_resources WHERE id = ? LIMIT 1",
      [resourceId]
    );
    await conn.commit();
    return mapResourceRow(rows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    if (uploadedKey) {
      try {
        await storage.deleteObject(uploadedKey);
      } catch (cleanupErr) {
        await recordFailedCleanup(uploadedKey, courseId, (cleanupErr as Error).message);
      }
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteLearningResource(
  courseId: number,
  resourceId: number,
  instructorId: number
): Promise<void> {
  const conn = await pool.getConnection();
  let storageKeyToDelete: string | null = null;

  try {
    await conn.beginTransaction();
    const course = await assertOwnedCourseForUpdate(conn, courseId, instructorId);

    const [rRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, storage_key FROM academy_learning_resources WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
      [resourceId, courseId]
    );
    if (rRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Learning resource not found in this course.");
    }

    if (course.approved_version_id) {
      await conn.query(
        "UPDATE academy_learning_resources SET is_archived = TRUE, resource_number = -id WHERE id = ?",
        [resourceId]
      );
    } else {
      storageKeyToDelete = String(rRows[0].storage_key);
      await conn.query("DELETE FROM academy_learning_resources WHERE id = ?", [resourceId]);
    }

    await writeCourseAuditLog(conn, {
      actorId: instructorId,
      action: "learning_resource_deleted",
      targetType: "academy_learning_resource",
      targetId: resourceId,
      targetUserId: instructorId,
      metadata: { courseId },
    });

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }

  if (storageKeyToDelete) {
    const storage = getStorageAdapter();
    try {
      await storage.deleteObject(storageKeyToDelete);
    } catch (storageErr) {
      await recordFailedCleanup(storageKeyToDelete, courseId, (storageErr as Error).message);
    }
  }
}

  export async function updateLearningResourceTitle(
    courseId: number,
    resourceId: number,
    instructorId: number,
    rawTitle: unknown
  ): Promise<AcademyLearningResourceRecord> {
    const title = stripHtml(String(rawTitle || "")).slice(0, 200);
    if (title.length < 2) {
      throw new AcademyServiceError(400, "Resource title must be at least 2 characters.");
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await assertOwnedCourseForUpdate(conn, courseId, instructorId);
      const [rows] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM academy_learning_resources WHERE id = ? AND course_id = ? AND is_archived = FALSE LIMIT 1 FOR UPDATE",
        [resourceId, courseId]
      );
      if (rows.length === 0) {
        await conn.rollback();
        throw new AcademyServiceError(404, "Learning resource not found in this course.");
      }
      await conn.query("UPDATE academy_learning_resources SET title = ? WHERE id = ?", [
        title,
        resourceId,
      ]);
      await writeCourseAuditLog(conn, {
        actorId: instructorId,
        action: "learning_resource_updated",
        targetType: "academy_learning_resource",
        targetId: resourceId,
        targetUserId: instructorId,
        metadata: { courseId },
      });
      const [updated] = await conn.query<RowDataPacket[]>(
        "SELECT * FROM academy_learning_resources WHERE id = ? LIMIT 1",
        [resourceId]
      );
      await conn.commit();
      return mapResourceRow(updated[0]);
    } catch (err) {
      try {
        await conn.rollback();
      } catch {}
      throw err;
    } finally {
      conn.release();
    }
  }

  export async function reorderLearningResources(
    courseId: number,
    topicId: number,
    instructorId: number,
    orderedResourceIds: number[]
  ): Promise<void> {
    if (!Array.isArray(orderedResourceIds) || orderedResourceIds.length === 0) {
      throw new AcademyServiceError(400, "orderedResourceIds must be a non-empty array.");
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await assertOwnedCourseForUpdate(conn, courseId, instructorId);
      const [rows] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM academy_learning_resources WHERE course_id = ? AND topic_id = ? AND is_archived = FALSE FOR UPDATE",
        [courseId, topicId]
      );
      const existingIds = rows.map((row) => Number(row.id));
      const uniqueInput = Array.from(new Set(orderedResourceIds.map(Number)));
      if (
        uniqueInput.length !== existingIds.length ||
        !existingIds.every((id) => uniqueInput.includes(id))
      ) {
        await conn.rollback();
        throw new AcademyServiceError(
          400,
          "orderedResourceIds must contain every resource ID belonging to this topic."
        );
      }
      await conn.query(
        "UPDATE academy_learning_resources SET resource_number = resource_number + 100000 WHERE course_id = ? AND topic_id = ? AND is_archived = FALSE",
        [courseId, topicId]
      );
      for (let index = 0; index < uniqueInput.length; index++) {
        await conn.query(
          "UPDATE academy_learning_resources SET resource_number = ? WHERE id = ? AND course_id = ? AND topic_id = ?",
          [index + 1, uniqueInput[index], courseId, topicId]
        );
      }
      await writeCourseAuditLog(conn, {
        actorId: instructorId,
        action: "learning_resources_reordered",
        targetType: "academy_topic",
        targetId: topicId,
        targetUserId: instructorId,
        metadata: { courseId, orderedResourceIds: uniqueInput },
      });
      await conn.commit();
    } catch (err) {
      try {
        await conn.rollback();
      } catch {}
      throw err;
    } finally {
      conn.release();
    }
  }
