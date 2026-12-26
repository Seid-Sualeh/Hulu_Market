import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { AcademyServiceError } from "./academy.service.js";
import { loadAuthorizedCourseAndSnapshot } from "./academyEntitlement.service.js";
import type { AcademyPhaseRecord, AcademyVideoRecord } from "./academy.types.js";

export const COMPLETION_THRESHOLD_PERCENT = 90;
export const MAX_SINGLE_INTERVAL_SECONDS = 65;

export type TimeInterval = [number, number];

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mergeWatchedIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals]
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  if (sorted.length === 0) return [];

  const merged: TimeInterval[] = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1] + 0.25) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export function computeCoveredSeconds(intervals: TimeInterval[]): number {
  let total = 0;
  for (const [s, e] of intervals) {
    if (e > s) total += e - s;
  }
  return Number(total.toFixed(2));
}

function findVideoInSnapshot(
  snapshot: AcademyPhaseRecord[],
  videoId: number
): AcademyVideoRecord | null {
  for (const phase of snapshot) {
    for (const topic of phase.topics || []) {
      for (const video of topic.videos || []) {
        if (Number(video.id) === videoId) {
          return video;
        }
      }
    }
  }
  return null;
}

function validateAndNormalizeIntervals(
  rawIntervals: unknown,
  durationSeconds: number
): TimeInterval[] {
  if (rawIntervals === undefined || rawIntervals === null) return [];
  if (!Array.isArray(rawIntervals)) {
    throw new AcademyServiceError(400, "watchedIntervals must be an array of [start, end] pairs.");
  }
  if (rawIntervals.length > 200) {
    throw new AcademyServiceError(400, "Too many intervals in a single progress update.");
  }

  const valid: TimeInterval[] = [];
  for (const item of rawIntervals) {
    if (!Array.isArray(item) || item.length !== 2) {
      throw new AcademyServiceError(400, "Each watched interval must be a [start, end] pair.");
    }
    const start = Number(item[0]);
    const end = Number(item[1]);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end <= start ||
      end > durationSeconds + 1
    ) {
      throw new AcademyServiceError(400, "Invalid watched interval bounds for video duration.");
    }
    const clampedEnd = Math.min(end, durationSeconds);
    if (clampedEnd - start > MAX_SINGLE_INTERVAL_SECONDS) {
      throw new AcademyServiceError(
        400,
        `Single watched interval cannot exceed ${MAX_SINGLE_INTERVAL_SECONDS} seconds.`
      );
    }
    if (clampedEnd > start) {
      valid.push([Number(start.toFixed(2)), Number(clampedEnd.toFixed(2))]);
    }
  }
  return valid;
}

function mapProgressRow(row: RowDataPacket) {
  return {
    id: Number(row.id),
    courseId: Number(row.course_id),
    courseVersionId: Number(row.course_version_id),
    videoId: Number(row.video_id),
    youtubeVideoId: String(row.youtube_video_id),
    durationSeconds: Number(row.duration_seconds),
    lastPositionSeconds: Number(row.last_position_seconds),
    watchedSeconds: Number(row.watched_seconds),
    completionPercent: Number(row.completion_percent),
    isWatched: Boolean(row.is_watched),
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function saveLessonProgress(params: {
  studentId: number;
  courseId: number;
  videoId: number;
  durationSeconds: number;
  lastPositionSeconds: number;
  watchedIntervals?: unknown;
  clientUpdatedAtMs?: number;
}) {
  const durationSeconds = Number(params.durationSeconds);
  const lastPositionSeconds = Number(params.lastPositionSeconds);
  const clientUpdatedAtMs = Number.isFinite(Number(params.clientUpdatedAtMs))
    ? Math.max(0, Math.floor(Number(params.clientUpdatedAtMs)))
    : Date.now();

  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 86400) {
    throw new AcademyServiceError(400, "Valid positive video duration is required.");
  }
  if (
    !Number.isFinite(lastPositionSeconds) ||
    lastPositionSeconds < 0 ||
    lastPositionSeconds > durationSeconds + 1
  ) {
    throw new AcademyServiceError(400, "Invalid playback position for video duration.");
  }
  const clampedPos = Math.min(Number(lastPositionSeconds.toFixed(2)), durationSeconds);

  const newIntervals = validateAndNormalizeIntervals(params.watchedIntervals, durationSeconds);

  // Enforce active buyer entitlement & approved curriculum membership
  const { courseId, version, snapshot, isInstructorPreview } = await loadAuthorizedCourseAndSnapshot({
    courseId: params.courseId,
    userId: params.studentId,
    userRole: "user",
  });

  if (isInstructorPreview) {
    throw new AcademyServiceError(403, "Instructor previews cannot record buyer learning progress.");
  }

  const video = findVideoInSnapshot(snapshot, params.videoId);
  if (!video) {
    throw new AcademyServiceError(
      404,
      "Lesson video does not belong to this course's approved curriculum."
    );
  }

  const courseVersionId = Number(version.id);

  // Ensure the unique row exists before taking a row lock so concurrent first-writes
  // serialize on the row lock instead of hitting an InnoDB gap-lock deadlock.
  await pool.query(
    `INSERT IGNORE INTO academy_video_progress (
      student_id, course_id, course_version_id, video_id, youtube_video_id,
      duration_seconds, last_position_seconds, watched_seconds,
      watched_intervals_json, completion_percent, is_watched, completed_at,
      client_updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, '[]', 0, FALSE, NULL, 0)`,
    [params.studentId, courseId, courseVersionId, params.videoId, video.youtubeVideoId, durationSeconds]
  );

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existingRows] = await conn.query<RowDataPacket[]>(
      `SELECT * FROM academy_video_progress
       WHERE student_id = ? AND course_id = ? AND video_id = ?
       LIMIT 1
       FOR UPDATE`,
      [params.studentId, courseId, params.videoId]
    );

    const existing = existingRows[0];
    const existingIntervals = safeJsonParse<TimeInterval[]>(existing.watched_intervals_json, []);
    const merged = mergeWatchedIntervals([...existingIntervals, ...newIntervals]);
    const effectiveDuration = Math.max(Number(existing.duration_seconds) || 0, durationSeconds);
    const watchedSeconds = Math.min(computeCoveredSeconds(merged), effectiveDuration);
    const completionPercent = Math.min(
      100,
      Number(((watchedSeconds / effectiveDuration) * 100).toFixed(2))
    );

    // Keep watched lessons marked as completed once 90% is reached
    const wasWatched = Boolean(existing.is_watched);
    const isWatched = wasWatched || completionPercent >= COMPLETION_THRESHOLD_PERCENT;
    const completedAt = existing.completed_at
      ? existing.completed_at
      : isWatched
      ? new Date()
      : null;

    // Stale-update protection across tabs/retries
    const isStalePosition =
      clientUpdatedAtMs > 0 && Number(existing.client_updated_at_ms) > clientUpdatedAtMs;
    const nextPosition = isStalePosition ? Number(existing.last_position_seconds) : clampedPos;
    const nextClientMs = Math.max(Number(existing.client_updated_at_ms) || 0, clientUpdatedAtMs);

    await conn.query(
      `UPDATE academy_video_progress
       SET course_version_id = ?,
           duration_seconds = ?,
           last_position_seconds = ?,
           watched_seconds = ?,
           watched_intervals_json = ?,
           completion_percent = ?,
           is_watched = ?,
           completed_at = ?,
           client_updated_at_ms = ?
       WHERE id = ?`,
      [
        courseVersionId,
        effectiveDuration,
        nextPosition,
        watchedSeconds,
        JSON.stringify(merged),
        completionPercent,
        isWatched,
        completedAt,
        nextClientMs,
        existing.id,
      ]
    );

    const [updated] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM academy_video_progress WHERE id = ? LIMIT 1",
      [existing.id]
    );
    await conn.commit();
    return mapProgressRow(updated[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function getLessonProgress(params: {
  studentId: number;
  courseId: number;
  videoId: number;
}) {
  const { courseId, version, snapshot } = await loadAuthorizedCourseAndSnapshot({
    courseId: params.courseId,
    userId: params.studentId,
    userRole: "user",
  });

  const video = findVideoInSnapshot(snapshot, params.videoId);
  if (!video) {
    throw new AcademyServiceError(
      404,
      "Lesson video does not belong to this course's approved curriculum."
    );
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_video_progress
     WHERE student_id = ? AND course_id = ? AND video_id = ?
     LIMIT 1`,
    [params.studentId, courseId, params.videoId]
  );

  if (rows.length === 0) {
    return {
      courseId,
      courseVersionId: Number(version.id),
      videoId: params.videoId,
      youtubeVideoId: video.youtubeVideoId,
      durationSeconds: 0,
      lastPositionSeconds: 0,
      watchedSeconds: 0,
      completionPercent: 0,
      isWatched: false,
      completedAt: null,
    };
  }

  return mapProgressRow(rows[0]);
}

export async function getCourseProgressSummary(params: {
  studentId: number;
  slug?: string;
  courseId?: number;
}) {
  const { course, courseId, version, snapshot } = await loadAuthorizedCourseAndSnapshot({
    slug: params.slug,
    courseId: params.courseId,
    userId: params.studentId,
    userRole: "user",
  });

  const [progressRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_video_progress
     WHERE student_id = ? AND course_id = ?`,
    [params.studentId, courseId]
  );

  const progressByVideoId = new Map<number, ReturnType<typeof mapProgressRow>>();
  for (const row of progressRows) {
    progressByVideoId.set(Number(row.video_id), mapProgressRow(row));
  }

  let courseTotal = 0;
  let courseCompleted = 0;

  const phases = snapshot.map((phase) => {
    let phaseTotal = 0;
    let phaseCompleted = 0;

    const topics = (phase.topics || []).map((topic) => {
      const videos = (topic.videos || []).map((v) => {
        const p = progressByVideoId.get(Number(v.id));
        const isWatched = Boolean(p?.isWatched);
        return {
          videoId: Number(v.id),
          videoNumber: Number(v.videoNumber),
          title: v.title,
          isWatched,
          completionPercent: p?.completionPercent ?? 0,
          lastPositionSeconds: p?.lastPositionSeconds ?? 0,
          watchedSeconds: p?.watchedSeconds ?? 0,
        };
      });

      const topicTotal = videos.length;
      const topicCompleted = videos.filter((v) => v.isWatched).length;
      phaseTotal += topicTotal;
      phaseCompleted += topicCompleted;

      return {
        topicId: Number(topic.id),
        topicNumber: Number(topic.topicNumber),
        title: topic.title,
        totalVideos: topicTotal,
        completedVideos: topicCompleted,
        remainingVideos: Math.max(0, topicTotal - topicCompleted),
        completionPercent: topicTotal === 0 ? 0 : Math.round((topicCompleted / topicTotal) * 100),
        videos,
      };
    });

    courseTotal += phaseTotal;
    courseCompleted += phaseCompleted;

    return {
      phaseId: Number(phase.id),
      phaseNumber: Number(phase.phaseNumber),
      title: phase.title,
      totalVideos: phaseTotal,
      completedVideos: phaseCompleted,
      remainingVideos: Math.max(0, phaseTotal - phaseCompleted),
      completionPercent: phaseTotal === 0 ? 0 : Math.round((phaseCompleted / phaseTotal) * 100),
      topics,
    };
  });

  return {
    courseId,
    slug: String(course.slug),
    approvedVersionId: Number(version.id),
    totalVideos: courseTotal,
    completedVideos: courseCompleted,
    remainingVideos: Math.max(0, courseTotal - courseCompleted),
    completionPercent: courseTotal === 0 ? 0 : Math.round((courseCompleted / courseTotal) * 100),
    phases,
  };
}
