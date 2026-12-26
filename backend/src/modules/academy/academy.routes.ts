import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import {
  authenticateToken,
  requireAdmin,
  requireApprovedInstructor,
} from "../../middleware/auth.js";
import { digitalFileUploadLimiter } from "../digital-products/digitalFiles.routes.js";
import { getMaxFileSizeLimit } from "../digital-products/digitalFileValidator.service.js";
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
import {
  createDraftCourse,
  createPhase,
  createTopic,
  createVideo,
  deleteDraftCourse,
  deleteLearningResource,
  deletePhase,
  deleteTopic,
  deleteVideo,
  getOwnedCourseDetails,
  listInstructorCourses,
  reorderPhases,
  reorderLearningResources,
  reorderTopics,
  reorderVideos,
  updateDraftCourse,
  updateLearningResourceTitle,
  updatePhase,
  updateTopic,
  updateVideo,
  uploadLearningResource,
} from "./academyCourses.service.js";
import {
  createApprovedCourseUpdateDraft,
  approveCourseVersion,
  getAdminCourseSubmissionDetails,
  getInstructorCourseSubmissionHistory,
  getPublicCatalogueCourseBySlug,
  listAdminCourseSubmissions,
  listPublicCatalogueCourses,
  rejectCourseVersion,
  submitApprovedCourseUpdateVersion,
  submitCourseForReview,
  withdrawPendingSubmission,
  withdrawPublishedCourse,
} from "./academyModeration.service.js";
import {
  ensureInstructorProfileExists,
  getAdminInstructorDetails,
  getInstructorCourseReport,
  investigateCourseAccess,
  listAccessInvestigations,
  listAdminInstructors,
} from "./academyAdmin.service.js";
import {
  getBuyerCoursePurchaseStatus,
  isAcademyPurchasingEnabled,
  listBuyerAcademyPurchases,
  purchaseAcademyCourse,
} from "./academyPurchase.service.js";
import {
  authorizeAndLoadCourseResource,
  checkBuyerCourseAccess,
  getAuthorizedCourseCurriculum,
  getAuthorizedLessonDetail,
  listBuyerEntitlements,
  retryPendingAcademyEntitlementEvents,
} from "./academyEntitlement.service.js";
import {
  getAdminAcademyDashboard,
  getBuyerAcademyDashboard,
  getInstructorAcademyDashboard,
  listAdminEntitlements,
} from "./academyDashboard.service.js";
import {
  getCourseProgressSummary,
  getLessonProgress,
  saveLessonProgress,
} from "./academyProgress.service.js";
import { ACADEMY_EXPERTISE_CATEGORIES, ACADEMY_OTHER_CATEGORY } from "./academy.types.js";

const tempUploadDir = path.resolve("storage/tmp_uploads");
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true, mode: 0o700 });
}

const resourceUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tempUploadDir),
    filename: (_req, _file, cb) => {
      cb(null, `acad_${crypto.randomBytes(20).toString("hex")}.tmp`);
    },
  }),
  limits: {
    fileSize: getMaxFileSizeLimit(),
    files: 1,
  },
});

async function safeUnlink(filePath?: string): Promise<void> {
  if (filePath && fs.existsSync(filePath)) {
    try {
      await fs.promises.unlink(filePath);
    } catch {}
  }
}

const academyPurchaseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  keyGenerator: (req: Request): string =>
    req.user?.id ? `acad_buy_user_${req.user.id}` : req.ip || "unknown",
  message: {
    success: false,
    error: "Too many course purchase attempts. Please wait a few minutes before trying again.",
  },
});

const academyResourceDownloadLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  keyGenerator: (req: Request): string =>
    req.user?.id ? `acad_dl_user_${req.user.id}` : req.ip || "unknown",
  message: {
    success: false,
    error: "Too many resource download requests. Please wait a moment and try again.",
  },
});

const academyProgressLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute (normal playback syncs every ~12s => ~5/min)
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
  keyGenerator: (req: Request): string =>
    req.user?.id ? `acad_prog_user_${req.user.id}` : req.ip || "unknown",
  message: {
    success: false,
    error: "Too many progress updates. Please wait a moment and try again.",
  },
});

function parsePositiveId(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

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
  res.json({
    success: true,
    categories: [...ACADEMY_EXPERTISE_CATEGORIES, ACADEMY_OTHER_CATEGORY],
  });
});

// ============================================================================
// PHASE 3: PUBLIC CATALOGUE ELIGIBILITY (Approved Active Courses Only)
// ============================================================================

academyRouter.get("/courses", async (req: Request, res: Response): Promise<void> => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const courses = await listPublicCatalogueCourses({ category, search });
    res.json({ success: true, courses });
  } catch (err) {
    handleAcademyError(res, err, "PublicCatalogue");
  }
});

academyRouter.get("/courses/:slug", async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      res.status(400).json({ success: false, error: "Invalid course slug." });
      return;
    }
    const course = await getPublicCatalogueCourseBySlug(slug);
    if (!course) {
      res.status(404).json({ success: false, error: "Course not found." });
      return;
    }
    res.json({ success: true, course });
  } catch (err) {
    handleAcademyError(res, err, "PublicCourseDetail");
  }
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
        otherExpertiseCategory:
          body.otherExpertiseCategory !== undefined && body.otherExpertiseCategory !== null
            ? String(body.otherExpertiseCategory)
            : null,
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

// ============================================================================
// PHASE 2: INSTRUCTOR COURSE AUTHORING & CURRICULUM MANAGEMENT
// All endpoints require authenticateToken + requireApprovedInstructor
// ============================================================================

academyRouter.post(
  "/instructor/courses",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const course = await createDraftCourse(req.user!.id, (req.body || {}) as Record<string, unknown>);
      res.status(201).json({ success: true, course });
    } catch (err) {
      handleAcademyError(res, err, "CreateCourse");
    }
  }
);

academyRouter.get(
  "/instructor/courses",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courses = await listInstructorCourses(req.user!.id);
      res.json({ success: true, courses });
    } catch (err) {
      handleAcademyError(res, err, "ListCourses");
    }
  }
);

academyRouter.get(
  "/instructor/courses/:courseId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const course = await getOwnedCourseDetails(courseId, req.user!.id);
      res.json({ success: true, course });
    } catch (err) {
      handleAcademyError(res, err, "GetCourse");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const course = await updateDraftCourse(
        courseId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.json({ success: true, course });
    } catch (err) {
      handleAcademyError(res, err, "UpdateCourse");
    }
  }
);

academyRouter.delete(
  "/instructor/courses/:courseId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      await deleteDraftCourse(courseId, req.user!.id);
      res.json({ success: true, message: "Draft course deleted." });
    } catch (err) {
      handleAcademyError(res, err, "DeleteCourse");
    }
  }
);

// Phases
academyRouter.post(
  "/instructor/courses/:courseId/phases",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const phase = await createPhase(courseId, req.user!.id, (req.body || {}) as Record<string, unknown>);
      res.status(201).json({ success: true, phase });
    } catch (err) {
      handleAcademyError(res, err, "CreatePhase");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/phases/reorder",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const orderedPhaseIds = Array.isArray(req.body?.orderedPhaseIds)
        ? req.body.orderedPhaseIds.map(Number)
        : [];
      await reorderPhases(courseId, req.user!.id, orderedPhaseIds);
      res.json({ success: true, message: "Phases reordered." });
    } catch (err) {
      handleAcademyError(res, err, "ReorderPhases");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/phases/:phaseId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const phaseId = parsePositiveId(req.params.phaseId);
      if (!courseId || !phaseId) {
        res.status(400).json({ success: false, error: "Invalid course or phase ID." });
        return;
      }
      const phase = await updatePhase(
        courseId,
        phaseId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.json({ success: true, phase });
    } catch (err) {
      handleAcademyError(res, err, "UpdatePhase");
    }
  }
);

academyRouter.delete(
  "/instructor/courses/:courseId/phases/:phaseId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const phaseId = parsePositiveId(req.params.phaseId);
      if (!courseId || !phaseId) {
        res.status(400).json({ success: false, error: "Invalid course or phase ID." });
        return;
      }
      await deletePhase(courseId, phaseId, req.user!.id);
      res.json({ success: true, message: "Phase deleted." });
    } catch (err) {
      handleAcademyError(res, err, "DeletePhase");
    }
  }
);

// Topics
academyRouter.post(
  "/instructor/courses/:courseId/phases/:phaseId/topics",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const phaseId = parsePositiveId(req.params.phaseId);
      if (!courseId || !phaseId) {
        res.status(400).json({ success: false, error: "Invalid course or phase ID." });
        return;
      }
      const topic = await createTopic(
        courseId,
        phaseId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.status(201).json({ success: true, topic });
    } catch (err) {
      handleAcademyError(res, err, "CreateTopic");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/phases/:phaseId/topics/reorder",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const phaseId = parsePositiveId(req.params.phaseId);
      if (!courseId || !phaseId) {
        res.status(400).json({ success: false, error: "Invalid course or phase ID." });
        return;
      }
      const orderedTopicIds = Array.isArray(req.body?.orderedTopicIds)
        ? req.body.orderedTopicIds.map(Number)
        : [];
      await reorderTopics(courseId, phaseId, req.user!.id, orderedTopicIds);
      res.json({ success: true, message: "Topics reordered." });
    } catch (err) {
      handleAcademyError(res, err, "ReorderTopics");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/topics/:topicId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const topicId = parsePositiveId(req.params.topicId);
      if (!courseId || !topicId) {
        res.status(400).json({ success: false, error: "Invalid course or topic ID." });
        return;
      }
      const topic = await updateTopic(
        courseId,
        topicId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.json({ success: true, topic });
    } catch (err) {
      handleAcademyError(res, err, "UpdateTopic");
    }
  }
);

academyRouter.delete(
  "/instructor/courses/:courseId/topics/:topicId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const topicId = parsePositiveId(req.params.topicId);
      if (!courseId || !topicId) {
        res.status(400).json({ success: false, error: "Invalid course or topic ID." });
        return;
      }
      await deleteTopic(courseId, topicId, req.user!.id);
      res.json({ success: true, message: "Topic deleted." });
    } catch (err) {
      handleAcademyError(res, err, "DeleteTopic");
    }
  }
);

// Videos (YouTube only)
academyRouter.post(
  "/instructor/courses/:courseId/topics/:topicId/videos",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const topicId = parsePositiveId(req.params.topicId);
      if (!courseId || !topicId) {
        res.status(400).json({ success: false, error: "Invalid course or topic ID." });
        return;
      }
      const video = await createVideo(
        courseId,
        topicId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.status(201).json({ success: true, video });
    } catch (err) {
      handleAcademyError(res, err, "CreateVideo");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/topics/:topicId/videos/reorder",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const topicId = parsePositiveId(req.params.topicId);
      if (!courseId || !topicId) {
        res.status(400).json({ success: false, error: "Invalid course or topic ID." });
        return;
      }
      const orderedVideoIds = Array.isArray(req.body?.orderedVideoIds)
        ? req.body.orderedVideoIds.map(Number)
        : [];
      await reorderVideos(courseId, topicId, req.user!.id, orderedVideoIds);
      res.json({ success: true, message: "Videos reordered." });
    } catch (err) {
      handleAcademyError(res, err, "ReorderVideos");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/videos/:videoId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const videoId = parsePositiveId(req.params.videoId);
      if (!courseId || !videoId) {
        res.status(400).json({ success: false, error: "Invalid course or video ID." });
        return;
      }
      const video = await updateVideo(
        courseId,
        videoId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.json({ success: true, video });
    } catch (err) {
      handleAcademyError(res, err, "UpdateVideo");
    }
  }
);

academyRouter.delete(
  "/instructor/courses/:courseId/videos/:videoId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const videoId = parsePositiveId(req.params.videoId);
      if (!courseId || !videoId) {
        res.status(400).json({ success: false, error: "Invalid course or video ID." });
        return;
      }
      await deleteVideo(courseId, videoId, req.user!.id);
      res.json({ success: true, message: "Video lesson deleted." });
    } catch (err) {
      handleAcademyError(res, err, "DeleteVideo");
    }
  }
);

// Learning Resources (Private Storage, Non-ZIP PDF/DOC/DOCX)
academyRouter.post(
  "/instructor/courses/:courseId/topics/:topicId/resources",
  authenticateToken,
  requireApprovedInstructor,
  digitalFileUploadLimiter,
  (req: Request, res: Response): void => {
    resourceUpload.single("file")(req, res, async (multerErr: unknown) => {
      const tempPath = req.file?.path;
      try {
        if (multerErr) {
          await safeUnlink(tempPath);
          const err = multerErr as Error & { code?: string };
          if (err.code === "LIMIT_FILE_SIZE") {
            const mb = Math.round(getMaxFileSizeLimit() / (1024 * 1024));
            res.status(400).json({
              success: false,
              error: `Resource file size exceeds the maximum permitted limit of ${mb} MB.`,
            });
            return;
          }
          res.status(400).json({ success: false, error: err.message || "Resource upload failed." });
          return;
        }

        const courseId = parsePositiveId(req.params.courseId);
        const topicId = parsePositiveId(req.params.topicId);
        if (!courseId || !topicId) {
          await safeUnlink(tempPath);
          res.status(400).json({ success: false, error: "Invalid course or topic ID." });
          return;
        }

        if (!req.file || !tempPath || !fs.existsSync(tempPath)) {
          await safeUnlink(tempPath);
          res.status(400).json({ success: false, error: "No resource file was uploaded." });
          return;
        }

        const buffer = await fs.promises.readFile(tempPath);
        await safeUnlink(tempPath);
        const replaceResourceId: number | undefined = req.body?.replaceResourceId
          ? parsePositiveId(req.body.replaceResourceId) ?? undefined
          : undefined;
        if (req.body?.replaceResourceId && !replaceResourceId) {
          res.status(400).json({ success: false, error: "Invalid resource ID for replacement." });
          return;
        }

        const resource = await uploadLearningResource({
          courseId,
          topicId,
          instructorId: req.user!.id,
          replaceResourceId,
          title: typeof req.body?.title === "string" ? req.body.title : undefined,
          buffer,
          originalFilename: req.file.originalname,
          mimeType: req.file.mimetype,
        });

        res.status(201).json({ success: true, resource });
      } catch (err) {
        await safeUnlink(tempPath);
        handleAcademyError(res, err, "UploadResource");
      }
    });
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/topics/:topicId/resources/reorder",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const topicId = parsePositiveId(req.params.topicId);
      if (!courseId || !topicId) {
        res.status(400).json({ success: false, error: "Invalid course or topic ID." });
        return;
      }
      const orderedResourceIds = Array.isArray(req.body?.orderedResourceIds)
        ? req.body.orderedResourceIds.map(Number)
        : [];
      await reorderLearningResources(courseId, topicId, req.user!.id, orderedResourceIds);
      res.json({ success: true, message: "Learning resources reordered." });
    } catch (err) {
      handleAcademyError(res, err, "ReorderResources");
    }
  }
);

academyRouter.patch(
  "/instructor/courses/:courseId/resources/:resourceId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const resourceId = parsePositiveId(req.params.resourceId);
      if (!courseId || !resourceId) {
        res.status(400).json({ success: false, error: "Invalid course or resource ID." });
        return;
      }
      const resource = await updateLearningResourceTitle(
        courseId,
        resourceId,
        req.user!.id,
        req.body?.title
      );
      res.json({ success: true, resource });
    } catch (err) {
      handleAcademyError(res, err, "UpdateResource");
    }
  }
);

academyRouter.delete(
  "/instructor/courses/:courseId/resources/:resourceId",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const resourceId = parsePositiveId(req.params.resourceId);
      if (!courseId || !resourceId) {
        res.status(400).json({ success: false, error: "Invalid course or resource ID." });
        return;
      }
      await deleteLearningResource(courseId, resourceId, req.user!.id);
      res.json({ success: true, message: "Learning resource removed." });
    } catch (err) {
      handleAcademyError(res, err, "DeleteResource");
    }
  }
);

// ============================================================================
// PHASE 3: INSTRUCTOR SUBMISSION, WITHDRAWAL & VERSION UPDATES
// ============================================================================

academyRouter.post(
  "/instructor/courses/:courseId/submit",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const result = await submitCourseForReview(courseId, req.user!.id, {
        updateType: req.body?.updateType,
        changeSummary: req.body?.changeSummary,
      });
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handleAcademyError(res, err, "SubmitCourse");
    }
  }
);

academyRouter.get(
  "/instructor/courses/:courseId/submissions",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const data = await getInstructorCourseSubmissionHistory(courseId, req.user!.id);
      res.json({ success: true, ...data });
    } catch (err) {
      handleAcademyError(res, err, "CourseSubmissions");
    }
  }
);

academyRouter.post(
  "/instructor/courses/:courseId/withdraw-submission",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const result = await withdrawPendingSubmission(courseId, req.user!.id);
      res.json({ success: true, ...result });
    } catch (err) {
      handleAcademyError(res, err, "WithdrawSubmission");
    }
  }
);

academyRouter.post(
  "/instructor/courses/:courseId/update-draft",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const version = await createApprovedCourseUpdateDraft(courseId, req.user!.id);
      res.status(201).json({ success: true, version });
    } catch (err) {
      handleAcademyError(res, err, "CreateCourseUpdateDraft");
    }
  }
);

academyRouter.post(
  "/instructor/courses/:courseId/versions",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const version = await submitApprovedCourseUpdateVersion(
        courseId,
        req.user!.id,
        (req.body || {}) as Record<string, unknown>
      );
      res.status(201).json({ success: true, version });
    } catch (err) {
      handleAcademyError(res, err, "SubmitCourseUpdateVersion");
    }
  }
);

academyRouter.post(
  "/instructor/courses/:courseId/withdraw",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
      const courseStatus = await withdrawPublishedCourse(courseId, req.user!.id, reason);
      res.json({ success: true, courseStatus });
    } catch (err) {
      handleAcademyError(res, err, "WithdrawCourse");
    }
  }
);

// ============================================================================
// PHASE 3: ADMIN COURSE MODERATION (Protected by requireAdmin)
// ============================================================================

academyRouter.get(
  "/admin/course-submissions",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status.trim() : undefined;
      if (
        status &&
        !["pending_review", "approved", "rejected", "withdrawn", "all"].includes(status)
      ) {
        res.status(400).json({ success: false, error: "Invalid moderation status filter." });
        return;
      }
      const submissions = await listAdminCourseSubmissions(status === "all" ? undefined : status);
      res.json({ success: true, submissions });
    } catch (err) {
      handleAcademyError(res, err, "AdminListCourseSubmissions");
    }
  }
);

academyRouter.get(
  "/admin/courses/:courseId",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const details = await getAdminCourseSubmissionDetails(courseId);
      res.json({ success: true, ...details });
    } catch (err) {
      handleAcademyError(res, err, "AdminGetCourseDetails");
    }
  }
);

academyRouter.post(
  "/admin/course-versions/:versionId/approve",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const versionId = parsePositiveId(req.params.versionId);
      if (!versionId) {
        res.status(400).json({ success: false, error: "Invalid course version ID." });
        return;
      }
      const result = await approveCourseVersion(versionId, req.user!.id);
      res.json({
        success: true,
        message: "Course version approved.",
        ...result,
      });
    } catch (err) {
      handleAcademyError(res, err, "AdminApproveCourseVersion");
    }
  }
);

academyRouter.post(
  "/admin/course-versions/:versionId/reject",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const versionId = parsePositiveId(req.params.versionId);
      if (!versionId) {
        res.status(400).json({ success: false, error: "Invalid course version ID." });
        return;
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const result = await rejectCourseVersion(versionId, req.user!.id, reason);
      res.json({
        success: true,
        message: "Course version rejected.",
        ...result,
      });
    } catch (err) {
      handleAcademyError(res, err, "AdminRejectCourseVersion");
    }
  }
);

// ============================================================================
// PHASE 4: INSTRUCTOR MANAGEMENT, REPORTING & ACCESS INVESTIGATION
// ============================================================================

// Instructor self-reporting (returns only authenticated instructor's own course counts)
academyRouter.get(
  "/instructor/reports/summary",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const report = await getInstructorCourseReport(req.user!.id);
      res.json({ success: true, report });
    } catch (err) {
      handleAcademyError(res, err, "SelfInstructorReport");
    }
  }
);

// Admin: list & search approved/suspended instructors
academyRouter.get(
  "/admin/instructors",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status.trim() : undefined;
      if (status && !["approved", "suspended", "all"].includes(status)) {
        res.status(400).json({ success: false, error: "Invalid instructor status filter." });
        return;
      }
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const data = await listAdminInstructors({
        status: status === "all" ? undefined : status,
        search,
        page,
        limit,
      });
      res.json({ success: true, ...data });
    } catch (err) {
      handleAcademyError(res, err, "AdminListInstructors");
    }
  }
);

// Admin: inspect individual instructor profile, application history, courses, report & audit logs
academyRouter.get(
  "/admin/instructors/:userId",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = parsePositiveId(req.params.userId);
      if (!userId) {
        res.status(400).json({ success: false, error: "Invalid instructor user ID." });
        return;
      }
      const details = await getAdminInstructorDetails(userId);
      res.json({ success: true, ...details });
    } catch (err) {
      handleAcademyError(res, err, "AdminGetInstructorDetails");
    }
  }
);

// Admin: instructor-level reporting
academyRouter.get(
  "/admin/instructors/:userId/report",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = parsePositiveId(req.params.userId);
      if (!userId) {
        res.status(400).json({ success: false, error: "Invalid instructor user ID." });
        return;
      }
      await ensureInstructorProfileExists(userId);
      const report = await getInstructorCourseReport(userId);
      res.json({ success: true, report });
    } catch (err) {
      handleAcademyError(res, err, "AdminInstructorReport");
    }
  }
);

// Admin: investigate reported course-access issue (read-only diagnosis, repair deferred to Phase 5)
academyRouter.post(
  "/admin/access-investigations",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const buyerId = parsePositiveId(req.body?.buyerId);
      const courseId = parsePositiveId(req.body?.courseId);
      let orderId: number | null = null;
      if (req.body?.orderId !== undefined && req.body?.orderId !== null && req.body?.orderId !== "") {
        const parsedOrderId = parsePositiveId(req.body.orderId);
        if (!parsedOrderId) {
          res.status(400).json({ success: false, error: "Invalid orderId." });
          return;
        }
        orderId = parsedOrderId;
      }
      if (!buyerId || !courseId) {
        res.status(400).json({ success: false, error: "Valid buyerId and courseId are required." });
        return;
      }
      const issueSummary = typeof req.body?.issueSummary === "string" ? req.body.issueSummary : "";
      const investigation = await investigateCourseAccess({
        buyerId,
        courseId,
        orderId,
        issueSummary,
        adminUserId: req.user!.id,
      });
      res.status(201).json({ success: true, investigation });
    } catch (err) {
      handleAcademyError(res, err, "AdminAccessInvestigation");
    }
  }
);

academyRouter.get(
  "/admin/access-investigations",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      let courseId: number | undefined;
      if (req.query.courseId !== undefined && req.query.courseId !== "") {
        const parsedCourseId = parsePositiveId(req.query.courseId);
        if (!parsedCourseId) {
          res.status(400).json({ success: false, error: "Invalid courseId filter." });
          return;
        }
        courseId = parsedCourseId;
      }

      let buyerId: number | undefined;
      if (req.query.buyerId !== undefined && req.query.buyerId !== "") {
        const parsedBuyerId = parsePositiveId(req.query.buyerId);
        if (!parsedBuyerId) {
          res.status(400).json({ success: false, error: "Invalid buyerId filter." });
          return;
        }
        buyerId = parsedBuyerId;
      }

      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim() : undefined;
      if (
        rawStatus &&
        ![
          "open",
          "diagnosed",
          "repair_deferred_pending_entitlement_system",
          "closed",
          "all",
        ].includes(rawStatus)
      ) {
        res.status(400).json({ success: false, error: "Invalid investigation status filter." });
        return;
      }
      const status = rawStatus === "all" ? undefined : rawStatus;

      const investigations = await listAccessInvestigations({
        courseId,
        buyerId,
        status,
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 20,
      });
      res.json({ success: true, investigations });
    } catch (err) {
      handleAcademyError(res, err, "AdminListAccessInvestigations");
    }
  }
);

// ============================================================================
// PHASE 5: COURSE PURCHASING & BUYER PURCHASE HISTORY (Escrow-Integrated)
// ============================================================================

academyRouter.post(
  "/courses/:courseId/purchase",
  authenticateToken,
  academyPurchaseLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const headerKey = req.header("Idempotency-Key");
      const bodyKey = typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey : undefined;
      const idempotencyKey = (headerKey || bodyKey || "").trim() || undefined;

      // Buyer identity, price, and instructor are derived strictly on the backend.
      const result = await purchaseAcademyCourse({
        courseId,
        buyerId: req.user!.id,
        buyerEmail: req.user?.email,
        idempotencyKey,
      });

      res.status(result.alreadyExisted ? 200 : 201).json({
        success: true,
        purchasingEnabled: isAcademyPurchasingEnabled(),
        ...result,
      });
    } catch (err) {
      handleAcademyError(res, err, "PurchaseCourse");
    }
  }
);

academyRouter.get(
  "/purchases/my",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const purchases = await listBuyerAcademyPurchases(req.user!.id);
      res.json({
        success: true,
        purchasingEnabled: isAcademyPurchasingEnabled(),
        purchases,
      });
    } catch (err) {
      handleAcademyError(res, err, "MyPurchases");
    }
  }
);

academyRouter.get(
  "/courses/:courseId/purchase-status",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const status = await getBuyerCoursePurchaseStatus(courseId, req.user!.id);
      res.json({
        success: true,
        purchasingEnabled: isAcademyPurchasingEnabled(),
        ...status,
      });
    } catch (err) {
      handleAcademyError(res, err, "CoursePurchaseStatus");
    }
  }
);

// ============================================================================
// PHASE 6: COURSE ENTITLEMENTS & SECURE LEARNING ACCESS
// ============================================================================

academyRouter.get(
  "/entitlements/my",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const entitlements = await listBuyerEntitlements(req.user!.id);
      res.json({ success: true, entitlements });
    } catch (err) {
      handleAcademyError(res, err, "MyEntitlements");
    }
  }
);

academyRouter.get(
  "/courses/:courseId/access",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      if (!courseId) {
        res.status(400).json({ success: false, error: "Invalid course ID." });
        return;
      }
      const access = await checkBuyerCourseAccess(courseId, req.user!.id);
      res.json({ success: true, ...access });
    } catch (err) {
      handleAcademyError(res, err, "CourseAccessCheck");
    }
  }
);

academyRouter.get(
  "/learn/:slug",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        res.status(400).json({ success: false, error: "Invalid course slug." });
        return;
      }
      const role = req.user?.role === "admin" ? "admin" : "user";
      const course = await getAuthorizedCourseCurriculum(slug, req.user!.id, role);
      res.json({ success: true, course });
    } catch (err) {
      handleAcademyError(res, err, "LearnCourseCurriculum");
    }
  }
);

academyRouter.get(
  "/learn/:slug/phases/:phaseNumber/topics/:topicNumber/videos/:videoNumber",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      const phaseNumber = parsePositiveId(req.params.phaseNumber);
      const topicNumber = parsePositiveId(req.params.topicNumber);
      const videoNumber = parsePositiveId(req.params.videoNumber);

      if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !phaseNumber || !topicNumber || !videoNumber) {
        res.status(400).json({ success: false, error: "Invalid lesson path parameters." });
        return;
      }
      const role = req.user?.role === "admin" ? "admin" : "user";
      const lesson = await getAuthorizedLessonDetail({
        slug,
        phaseNumber,
        topicNumber,
        videoNumber,
        userId: req.user!.id,
        userRole: role,
      });
      res.json({ success: true, lesson });
    } catch (err) {
      handleAcademyError(res, err, "LearnVideoLesson");
    }
  }
);

academyRouter.get(
  "/learn/:courseId/resources/:resourceId/download",
  authenticateToken,
  academyResourceDownloadLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const resourceId = parsePositiveId(req.params.resourceId);
      if (!courseId || !resourceId) {
        res.status(400).json({ success: false, error: "Invalid course or resource ID." });
        return;
      }
      const role = req.user?.role === "admin" ? "admin" : "user";
      const file = await authorizeAndLoadCourseResource({
        courseId,
        resourceId,
        userId: req.user!.id,
        userRole: role,
      });

      const safeDownloadName = file.originalFilename.replace(/["\\\r\n]/g, "_");
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
      res.setHeader("Content-Length", String(file.buffer.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      res.send(file.buffer);
    } catch (err) {
      handleAcademyError(res, err, "DownloadCourseResource");
    }
  }
);

academyRouter.post(
  "/admin/entitlements/retry-outbox",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const limit = req.body?.limit ? Number(req.body.limit) : 50;
      const result = await retryPendingAcademyEntitlementEvents(limit);
      res.json({ success: true, ...result });
    } catch (err) {
      handleAcademyError(res, err, "AdminRetryOutbox");
    }
  }
);

// ============================================================================
// PHASE 7: BUYER, INSTRUCTOR & ADMIN ACADEMY DASHBOARDS
// ============================================================================

academyRouter.get(
  "/dashboard/buyer",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const dashboard = await getBuyerAcademyDashboard(req.user!.id);
      res.json({ success: true, ...dashboard });
    } catch (err) {
      handleAcademyError(res, err, "BuyerDashboard");
    }
  }
);

academyRouter.get(
  "/dashboard/instructor",
  authenticateToken,
  requireApprovedInstructor,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;
      const dashboard = await getInstructorAcademyDashboard(req.user!.id, { page, limit });
      res.json({ success: true, ...dashboard });
    } catch (err) {
      handleAcademyError(res, err, "InstructorDashboard");
    }
  }
);

academyRouter.get(
  "/admin/dashboard",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;
      const dashboard = await getAdminAcademyDashboard({ page, limit });
      res.json({ success: true, ...dashboard });
    } catch (err) {
      handleAcademyError(res, err, "AdminDashboard");
    }
  }
);

academyRouter.get(
  "/admin/entitlements",
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status.trim() : undefined;
      if (status && !["active", "revoked_refund", "suspended", "all"].includes(status)) {
        res.status(400).json({ success: false, error: "Invalid entitlement status filter." });
        return;
      }
      const courseId = req.query.courseId ? parsePositiveId(req.query.courseId) ?? undefined : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;
      const data = await listAdminEntitlements({
        status: status === "all" ? undefined : status,
        courseId,
        page,
        limit,
      });
      res.json({ success: true, ...data });
    } catch (err) {
      handleAcademyError(res, err, "AdminListEntitlements");
    }
  }
);

// ============================================================================
// PHASE 8: LEARNING PROGRESS & 90% COMPLETION TRACKING
// ============================================================================

academyRouter.put(
  "/learn/:courseId/videos/:videoId/progress",
  authenticateToken,
  academyProgressLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const videoId = parsePositiveId(req.params.videoId);
      if (!courseId || !videoId) {
        res.status(400).json({ success: false, error: "Invalid course or video ID." });
        return;
      }

      // Derive student identity strictly from JWT; ignore any client-supplied studentId
      const progress = await saveLessonProgress({
        studentId: req.user!.id,
        courseId,
        videoId,
        durationSeconds: Number(req.body?.durationSeconds),
        lastPositionSeconds: Number(req.body?.lastPositionSeconds),
        watchedIntervals: req.body?.watchedIntervals,
        clientUpdatedAtMs: req.body?.clientUpdatedAtMs,
      });

      res.json({ success: true, progress });
    } catch (err) {
      handleAcademyError(res, err, "SaveLessonProgress");
    }
  }
);

academyRouter.get(
  "/learn/:courseId/videos/:videoId/progress",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const courseId = parsePositiveId(req.params.courseId);
      const videoId = parsePositiveId(req.params.videoId);
      if (!courseId || !videoId) {
        res.status(400).json({ success: false, error: "Invalid course or video ID." });
        return;
      }

      const progress = await getLessonProgress({
        studentId: req.user!.id,
        courseId,
        videoId,
      });
      res.json({ success: true, progress });
    } catch (err) {
      handleAcademyError(res, err, "GetLessonProgress");
    }
  }
);

academyRouter.get(
  "/learn/:slug/progress",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        res.status(400).json({ success: false, error: "Invalid course slug." });
        return;
      }
      const progress = await getCourseProgressSummary({
        studentId: req.user!.id,
        slug,
      });
      res.json({ success: true, progress });
    } catch (err) {
      handleAcademyError(res, err, "GetCourseProgress");
    }
  }
);
