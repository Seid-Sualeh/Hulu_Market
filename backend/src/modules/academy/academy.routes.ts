import { Router, type Request, type Response } from "express";
import {
  authenticateToken,
  requireAdmin,
  requireApprovedInstructor,
} from "../../middleware/auth.js";
import {
  AcademyServiceError,
  approveInstructorApplication,
  getAdminApplicationDetails,
  getApplicantApplications,
  listAcademyAuditLogs,
  listAdminApplications,
  rejectInstructorApplication,
  submitInstructorApplication,
  suspendInstructorProfile,
} from "./academy.service.js";
import { ACADEMY_EXPERTISE_CATEGORIES } from "./academy.types.js";

export const academyRouter = Router();

function handleAcademyError(res: Response, err: unknown, context: string) {
  if (err instanceof AcademyServiceError) {
    res.status(err.statusCode).json({ success: false, error: err.message });
    return;
  }
  console.error(`[Academy ${context} Error]:`, (err as Error).message);
  res.status(500).json({
    success: false,
    error: "An unexpected error occurred while processing the Academy request.",
  });
}

// ============================================================================
// PUBLIC METADATA
// ============================================================================

academyRouter.get("/categories", (_req: Request, res: Response) => {
  res.json({ success: true, categories: ACADEMY_EXPERTISE_CATEGORIES });
});

// ============================================================================
// APPLICANT ROUTES (Authenticated User — Identity Derived Strictly From JWT)
// ============================================================================

academyRouter.post(
  "/instructor-applications",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await submitInstructorApplication(req.user!.id, {
        fullName: String(body.fullName || ""),
        headline: String(body.headline || ""),
        biography: String(body.biography || ""),
        expertiseCategories: Array.isArray(body.expertiseCategories)
          ? body.expertiseCategories.map(String)
          : [],
        portfolioUrl:
          body.portfolioUrl !== undefined && body.portfolioUrl !== null
            ? String(body.portfolioUrl)
            : null,
        ownershipDeclared: body.ownershipDeclared === true,
      });

      res.status(201).json({
        success: true,
        isResubmission: result.isResubmission,
        application: result.application,
      });
    } catch (err) {
      handleAcademyError(res, err, "SubmitApplication");
    }
  }
);

academyRouter.get(
  "/instructor-applications/me",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const data = await getApplicantApplications(req.user!.id);
      res.json({ success: true, ...data });
    } catch (err) {
      handleAcademyError(res, err, "MyApplications");
    }
  }
);

academyRouter.get(
  "/instructor-applications/me/latest",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const data = await getApplicantApplications(req.user!.id);
      res.json({
        success: true,
        latestApplication: data.latestApplication,
        instructorProfile: data.instructorProfile,
      });
    } catch (err) {
      handleAcademyError(res, err, "MyLatestApplication");
    }
  }
);

// Additive Instructor Authorization verification endpoint (Phase 1)
academyRouter.get(
  "/instructor/me",
  authenticateToken,
  requireApprovedInstructor,
  (req: Request, res: Response): void => {
    res.json({
      success: true,
      instructor: req.instructorProfile,
    });
  }
);

// ============================================================================
// ADMIN REVIEW ROUTES (Protected by requireAdmin)
// ============================================================================

academyRouter.get(
  "/admin/instructor-applications",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status.trim() : undefined;
      if (status && !["pending", "approved", "rejected", "all"].includes(status)) {
        res.status(400).json({ success: false, error: "Invalid application status filter." });
        return;
      }
      const applications = await listAdminApplications(status === "all" ? undefined : status);
      res.json({ success: true, applications });
    } catch (err) {
      handleAcademyError(res, err, "AdminListApplications");
    }
  }
);

academyRouter.get(
  "/admin/instructor-applications/:id",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ success: false, error: "Invalid application ID." });
        return;
      }
      const details = await getAdminApplicationDetails(id);
      res.json({ success: true, ...details });
    } catch (err) {
      handleAcademyError(res, err, "AdminGetApplication");
    }
  }
);

academyRouter.post(
  "/admin/instructor-applications/:id/approve",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ success: false, error: "Invalid application ID." });
        return;
      }
      const result = await approveInstructorApplication(id, req.user!.id);
      res.json({
        success: true,
        message: "Instructor application approved.",
        ...result,
      });
    } catch (err) {
      handleAcademyError(res, err, "AdminApproveApplication");
    }
  }
);

academyRouter.post(
  "/admin/instructor-applications/:id/reject",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id) || id <= 0) {
        res.status(400).json({ success: false, error: "Invalid application ID." });
        return;
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const application = await rejectInstructorApplication(id, req.user!.id, reason);
      res.json({
        success: true,
        message: "Instructor application rejected.",
        application,
      });
    } catch (err) {
      handleAcademyError(res, err, "AdminRejectApplication");
    }
  }
);

academyRouter.post(
  "/admin/instructors/:userId/suspend",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const targetUserId = parseInt(String(req.params.userId), 10);
      if (isNaN(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ success: false, error: "Invalid user ID." });
        return;
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const instructorProfile = await suspendInstructorProfile(targetUserId, req.user!.id, reason);
      res.json({
        success: true,
        message: "Instructor privileges suspended.",
        instructorProfile,
      });
    } catch (err) {
      handleAcademyError(res, err, "AdminSuspendInstructor");
    }
  }
);

academyRouter.get(
  "/admin/audit-logs",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const limit = parseInt(String(req.query.limit || "50"), 10);
      const logs = await listAcademyAuditLogs(limit);
      res.json({ success: true, logs });
    } catch (err) {
      handleAcademyError(res, err, "AdminAuditLogs");
    }
  }
);
