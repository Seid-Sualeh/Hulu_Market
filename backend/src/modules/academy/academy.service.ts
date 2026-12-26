import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { createNotification, notifyAdmins } from "../notifications/notifications.service.js";
import {
  ACADEMY_EXPERTISE_CATEGORIES,
  ACADEMY_OTHER_CATEGORY,
  type AcademyAuditLogRecord,
  type AdminInstructorApplicationSummary,
  type InstructorApplicationRecord,
  type InstructorApplicationStatus,
  type InstructorProfileStatus,
  type InstructorProfileSummary,
  type SubmitInstructorApplicationInput,
} from "./academy.types.js";

const VALID_EXPERTISE_SET = new Set<string>(ACADEMY_EXPERTISE_CATEGORIES);

export class AcademyServiceError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "AcademyServiceError";
    this.statusCode = statusCode;
  }
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function isSafePortfolioUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapApplicationRow(
  row: RowDataPacket,
  includeReviewerId = false
): InstructorApplicationRecord {
  const mapped: InstructorApplicationRecord = {
    id: Number(row.id),
    userId: Number(row.user_id),
    fullName: String(row.full_name || ""),
    headline: String(row.headline || ""),
    biography: String(row.biography || ""),
    expertiseCategories: safeJsonParse<string[]>(row.expertise_categories_json, []),
    portfolioUrl: row.portfolio_url ? String(row.portfolio_url) : null,
    ownershipDeclared: Boolean(row.ownership_declared),
    declaredAt: row.declared_at ? new Date(row.declared_at).toISOString() : null,
    status: row.status as InstructorApplicationStatus,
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

function mapProfileRow(row: RowDataPacket): InstructorProfileSummary {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    applicationId: Number(row.application_id),
    status: row.status as InstructorProfileStatus,
    approvedAt: new Date(row.approved_at).toISOString(),
    suspendedAt: row.suspended_at ? new Date(row.suspended_at).toISOString() : null,
    suspensionReason: row.suspension_reason ? String(row.suspension_reason) : null,
  };
}

function mapAuditRow(row: RowDataPacket): AcademyAuditLogRecord {
  return {
    id: Number(row.id),
    actorId: Number(row.actor_id),
    actorRole: row.actor_role === "admin" ? "admin" : "user",
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: Number(row.target_id),
    targetUserId: Number(row.target_user_id),
    note: row.note ? String(row.note) : null,
    metadata: safeJsonParse<Record<string, unknown> | null>(row.metadata_json, null),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

async function writeAcademyAuditLog(
  conn: PoolConnection,
  params: {
    actorId: number;
    actorRole: "user" | "admin";
    action: string;
    targetType: "instructor_application" | "instructor_profile";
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

function validateSubmissionInput(raw: SubmitInstructorApplicationInput) {
  const fullName = stripHtml(String(raw.fullName || ""));
  if (fullName.length < 3 || fullName.length > 150) {
    throw new AcademyServiceError(400, "Full name must be between 3 and 150 characters.");
  }

  const headline = stripHtml(String(raw.headline || ""));
  if (headline.length < 5 || headline.length > 200) {
    throw new AcademyServiceError(400, "Professional headline must be between 5 and 200 characters.");
  }

  const biography = stripHtml(String(raw.biography || ""));
  if (biography.length < 20 || biography.length > 3000) {
    throw new AcademyServiceError(400, "Biography must be between 20 and 3000 characters.");
  }

  if (!Array.isArray(raw.expertiseCategories)) {
    throw new AcademyServiceError(400, "Select at least one expertise category.");
  }
  const selectedCategories = raw.expertiseCategories.map((c) => stripHtml(String(c)));
  if (selectedCategories.includes(ACADEMY_OTHER_CATEGORY)) {
    throw new AcademyServiceError(400, "Enter a name for the Other expertise category.");
  }
  for (const cat of selectedCategories) {
    if (!VALID_EXPERTISE_SET.has(cat)) {
      throw new AcademyServiceError(400, `Unsupported expertise category: ${cat}`);
    }
  }

  const otherCategory =
    raw.otherExpertiseCategory === undefined || raw.otherExpertiseCategory === null
      ? ""
      : stripHtml(String(raw.otherExpertiseCategory));
  if (otherCategory && (otherCategory.length < 2 || otherCategory.length > 80)) {
    throw new AcademyServiceError(400, "Custom expertise category must be between 2 and 80 characters.");
  }
  if (otherCategory.toLowerCase() === ACADEMY_OTHER_CATEGORY.toLowerCase()) {
    throw new AcademyServiceError(400, "Enter the name of your custom expertise category.");
  }

  const uniqueCategories = Array.from(
    new Set([...selectedCategories, ...(otherCategory ? [otherCategory] : [])])
  );
  if (uniqueCategories.length === 0) {
    throw new AcademyServiceError(400, "Select or enter at least one expertise category.");
  }
  if (uniqueCategories.length > 5) {
    throw new AcademyServiceError(400, "You can select at most 5 expertise categories.");
  }

  let portfolioUrl: string | null = null;
  if (raw.portfolioUrl !== undefined && raw.portfolioUrl !== null && String(raw.portfolioUrl).trim() !== "") {
    const trimmedUrl = String(raw.portfolioUrl).trim();
    if (trimmedUrl.length > 500 || !isSafePortfolioUrl(trimmedUrl)) {
      throw new AcademyServiceError(
        400,
        "Portfolio URL must be a valid http:// or https:// URL (max 500 characters)."
      );
    }
    portfolioUrl = trimmedUrl;
  }

  if (raw.ownershipDeclared !== true) {
    throw new AcademyServiceError(
      400,
      "You must accept the content ownership and authorization declaration before applying."
    );
  }

  return {
    fullName,
    headline,
    biography,
    expertiseCategories: uniqueCategories,
    portfolioUrl,
  };
}

export async function submitInstructorApplication(
  userId: number,
  rawInput: SubmitInstructorApplicationInput
): Promise<{ application: InstructorApplicationRecord; isResubmission: boolean }> {
  const clean = validateSubmissionInput(rawInput);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Serialize concurrent submissions for the same user
    const [userRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM users WHERE id = ? LIMIT 1 FOR UPDATE",
      [userId]
    );
    if (userRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "User account not found.");
    }

    // Check existing authoritative instructor profile
    const [profileRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, status FROM instructor_profiles WHERE user_id = ? LIMIT 1 FOR UPDATE",
      [userId]
    );
    if (profileRows.length > 0) {
      const pStatus = String(profileRows[0].status);
      await conn.rollback();
      if (pStatus === "suspended") {
        throw new AcademyServiceError(
          403,
          "Your instructor account is currently suspended. Please contact support."
        );
      }
      throw new AcademyServiceError(409, "You are already an approved Hulu Market Academy instructor.");
    }

    // Enforce single pending application rule
    const [pendingRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM instructor_applications WHERE user_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE",
      [userId]
    );
    if (pendingRows.length > 0) {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        "You already have a pending instructor application under review."
      );
    }

    // Check if user has prior rejected application(s) to distinguish resubmission
    const [priorRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM instructor_applications WHERE user_id = ? LIMIT 1",
      [userId]
    );
    const isResubmission = priorRows.length > 0;

    // Insert brand-new application row (never overwrite previous rejected rows)
    const [insertRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO instructor_applications (
        user_id, full_name, headline, biography, expertise_categories_json,
        portfolio_url, ownership_declared, declared_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, TRUE, NOW(), 'pending')`,
      [
        userId,
        clean.fullName,
        clean.headline,
        clean.biography,
        JSON.stringify(clean.expertiseCategories),
        clean.portfolioUrl,
      ]
    );

    const applicationId = insertRes.insertId;

    await writeAcademyAuditLog(conn, {
      actorId: userId,
      actorRole: "user",
      action: isResubmission
        ? "instructor_application_resubmitted"
        : "instructor_application_submitted",
      targetType: "instructor_application",
      targetId: applicationId,
      targetUserId: userId,
      metadata: { expertiseCategories: clean.expertiseCategories },
    });

    await createNotification({
      userId,
      type: "system",
      title: isResubmission
        ? "Instructor Application Resubmitted"
        : "Instructor Application Submitted",
      message:
        "Your Hulu Market Academy instructor application has been received and is pending administrator review.",
      actionUrl: "/educational-videos",
      actionLabel: "View Academy",
      eventKey: `academy_inst_app_submitted_${applicationId}`,
      conn,
    });

    await notifyAdmins({
      type: "system",
      title: isResubmission
        ? "Resubmitted Instructor Application Pending Review"
        : "New Instructor Application Pending Review",
      message: `${clean.fullName} submitted an instructor application (${clean.headline}).`,
      actionUrl: "/admin",
      actionLabel: "Review Applications",
      eventKey: `academy_admin_inst_app_${applicationId}`,
      conn,
    });

    const [createdRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_applications WHERE id = ? LIMIT 1",
      [applicationId]
    );

    await conn.commit();

    return {
      application: mapApplicationRow(createdRows[0], false),
      isResubmission,
    };
  } catch (err: unknown) {
    try {
      await conn.rollback();
    } catch {}
    if (err instanceof AcademyServiceError) throw err;
    const mysqlErr = err as { code?: string };
    if (mysqlErr?.code === "ER_DUP_ENTRY") {
      throw new AcademyServiceError(
        409,
        "You already have a pending instructor application under review."
      );
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function getApplicantApplications(userId: number): Promise<{
  applications: InstructorApplicationRecord[];
  latestApplication: InstructorApplicationRecord | null;
  instructorProfile: InstructorProfileSummary | null;
}> {
  const [appRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM instructor_applications
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC`,
    [userId]
  );

  const [profileRows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM instructor_profiles WHERE user_id = ? LIMIT 1",
    [userId]
  );

  const applications = appRows.map((r) => mapApplicationRow(r, false));
  return {
    applications,
    latestApplication: applications.length > 0 ? applications[0] : null,
    instructorProfile: profileRows.length > 0 ? mapProfileRow(profileRows[0]) : null,
  };
}

export async function listAdminApplications(statusFilter?: string): Promise<AdminInstructorApplicationSummary[]> {
  const conditions: string[] = [];
  const params: string[] = [];

  if (statusFilter && ["pending", "approved", "rejected"].includes(statusFilter)) {
    conditions.push("a.status = ?");
    params.push(statusFilter);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       a.*,
       u.email AS applicant_email,
       u.first_name AS applicant_first_name,
       u.last_name AS applicant_last_name,
       p.status AS instructor_profile_status
     FROM instructor_applications a
     JOIN users u ON a.user_id = u.id
     LEFT JOIN instructor_profiles p ON a.user_id = p.user_id
     ${whereClause}
     ORDER BY a.created_at DESC, a.id DESC`,
    params
  );

  return rows.map((row) => ({
    ...mapApplicationRow(row, true),
    applicantEmail: String(row.applicant_email || ""),
    applicantFirstName: String(row.applicant_first_name || ""),
    applicantLastName: String(row.applicant_last_name || ""),
    instructorProfileStatus: row.instructor_profile_status
      ? (String(row.instructor_profile_status) as InstructorProfileStatus)
      : null,
  }));
}

export async function getAdminApplicationDetails(applicationId: number): Promise<{
  application: AdminInstructorApplicationSummary;
  history: InstructorApplicationRecord[];
  auditLogs: AcademyAuditLogRecord[];
}> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       a.*,
       u.email AS applicant_email,
       u.first_name AS applicant_first_name,
       u.last_name AS applicant_last_name,
       p.status AS instructor_profile_status
     FROM instructor_applications a
     JOIN users u ON a.user_id = u.id
     LEFT JOIN instructor_profiles p ON a.user_id = p.user_id
     WHERE a.id = ?
     LIMIT 1`,
    [applicationId]
  );

  if (rows.length === 0) {
    throw new AcademyServiceError(404, "Instructor application not found.");
  }

  const row = rows[0];
  const applicantUserId = Number(row.user_id);

  const [historyRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM instructor_applications
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC`,
    [applicantUserId]
  );

  const [auditRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM academy_audit_logs
     WHERE target_user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 50`,
    [applicantUserId]
  );

  return {
    application: {
      ...mapApplicationRow(row, true),
      applicantEmail: String(row.applicant_email || ""),
      applicantFirstName: String(row.applicant_first_name || ""),
      applicantLastName: String(row.applicant_last_name || ""),
      instructorProfileStatus: row.instructor_profile_status
        ? (String(row.instructor_profile_status) as InstructorProfileStatus)
        : null,
    },
    history: historyRows.map((r) => mapApplicationRow(r, true)),
    auditLogs: auditRows.map(mapAuditRow),
  };
}

export async function approveInstructorApplication(
  applicationId: number,
  adminUserId: number
): Promise<{
  application: InstructorApplicationRecord;
  instructorProfile: InstructorProfileSummary;
}> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_applications WHERE id = ? LIMIT 1 FOR UPDATE",
      [applicationId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Instructor application not found.");
    }

    const app = rows[0];
    const applicantUserId = Number(app.user_id);

    if (applicantUserId === adminUserId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Administrators cannot approve their own instructor application.");
    }

    if (app.status !== "pending") {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        `Application has already been ${app.status} and cannot be modified.`
      );
    }

    await conn.query(
      `UPDATE instructor_applications
       SET status = 'approved', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = NULL
       WHERE id = ?`,
      [adminUserId, applicationId]
    );

    await conn.query(
      `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
       VALUES (?, ?, 'approved', ?, NOW())
       ON DUPLICATE KEY UPDATE
         application_id = VALUES(application_id),
         status = 'approved',
         approved_by = VALUES(approved_by),
         approved_at = NOW(),
         suspended_by = NULL,
         suspended_at = NULL,
         suspension_reason = NULL`,
      [applicantUserId, applicationId, adminUserId]
    );

    await writeAcademyAuditLog(conn, {
      actorId: adminUserId,
      actorRole: "admin",
      action: "instructor_application_approved",
      targetType: "instructor_application",
      targetId: applicationId,
      targetUserId: applicantUserId,
    });

    await createNotification({
      userId: applicantUserId,
      type: "system",
      title: "Instructor Application Approved",
      message:
        "Congratulations! Your Hulu Market Academy instructor application has been approved.",
      actionUrl: "/educational-videos",
      actionLabel: "Open Academy",
      eventKey: `academy_inst_app_approved_${applicationId}`,
      conn,
    });

    const [updatedAppRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_applications WHERE id = ? LIMIT 1",
      [applicationId]
    );
    const [profileRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_profiles WHERE user_id = ? LIMIT 1",
      [applicantUserId]
    );

    await conn.commit();

    return {
      application: mapApplicationRow(updatedAppRows[0], true),
      instructorProfile: mapProfileRow(profileRows[0]),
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

export async function rejectInstructorApplication(
  applicationId: number,
  adminUserId: number,
  rawReason: string
): Promise<InstructorApplicationRecord> {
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

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_applications WHERE id = ? LIMIT 1 FOR UPDATE",
      [applicationId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Instructor application not found.");
    }

    const app = rows[0];
    const applicantUserId = Number(app.user_id);

    if (applicantUserId === adminUserId) {
      await conn.rollback();
      throw new AcademyServiceError(403, "Administrators cannot review their own instructor application.");
    }

    if (app.status !== "pending") {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        `Application has already been ${app.status} and cannot be modified.`
      );
    }

    await conn.query(
      `UPDATE instructor_applications
       SET status = 'rejected', reviewed_by = ?, reviewed_at = NOW(), rejection_reason = ?
       WHERE id = ?`,
      [adminUserId, reason, applicationId]
    );

    await writeAcademyAuditLog(conn, {
      actorId: adminUserId,
      actorRole: "admin",
      action: "instructor_application_rejected",
      targetType: "instructor_application",
      targetId: applicationId,
      targetUserId: applicantUserId,
      note: reason,
    });

    await createNotification({
      userId: applicantUserId,
      type: "system",
      title: "Instructor Application Rejected",
      message: `Your Hulu Market Academy instructor application was not approved. Reason: ${reason}`,
      actionUrl: "/educational-videos",
      actionLabel: "View Details",
      eventKey: `academy_inst_app_rejected_${applicationId}`,
      conn,
    });

    const [updatedRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_applications WHERE id = ? LIMIT 1",
      [applicationId]
    );

    await conn.commit();
    return mapApplicationRow(updatedRows[0], true);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function suspendInstructorProfile(
  targetUserId: number,
  adminUserId: number,
  rawReason: string
): Promise<InstructorProfileSummary> {
  const reason = stripHtml(String(rawReason || ""));
  if (reason.length < 10 || reason.length > 1000) {
    throw new AcademyServiceError(
      400,
      "A meaningful suspension reason (10 to 1000 characters) is required."
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_profiles WHERE user_id = ? LIMIT 1 FOR UPDATE",
      [targetUserId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Instructor profile not found.");
    }

    const profile = rows[0];
    if (profile.status === "suspended") {
      await conn.rollback();
      throw new AcademyServiceError(409, "Instructor is already suspended.");
    }

    await conn.query(
      `UPDATE instructor_profiles
       SET status = 'suspended', suspended_by = ?, suspended_at = NOW(), suspension_reason = ?
       WHERE id = ?`,
      [adminUserId, reason, profile.id]
    );

    await writeAcademyAuditLog(conn, {
      actorId: adminUserId,
      actorRole: "admin",
      action: "instructor_suspended",
      targetType: "instructor_profile",
      targetId: Number(profile.id),
      targetUserId,
      note: reason,
    });

    await createNotification({
      userId: targetUserId,
      type: "system",
      title: "Instructor Privileges Suspended",
      message: `Your Hulu Market Academy instructor privileges have been suspended. Reason: ${reason}`,
      actionUrl: "/educational-videos",
      actionLabel: "Open Academy",
      eventKey: `academy_inst_suspended_${profile.id}_${Date.now()}`,
      conn,
    });

    const [updatedRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM instructor_profiles WHERE id = ? LIMIT 1",
      [profile.id]
    );

    await conn.commit();
    return mapProfileRow(updatedRows[0]);
  } catch (err) {
    try {
      await conn.rollback();
    } catch {}
    throw err;
  } finally {
    conn.release();
  }
}

export async function listAcademyAuditLogs(limit = 50): Promise<AcademyAuditLogRecord[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM academy_audit_logs ORDER BY created_at DESC, id DESC LIMIT ?",
    [safeLimit]
  );
  return rows.map(mapAuditRow);
}
