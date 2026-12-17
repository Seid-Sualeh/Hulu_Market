import crypto from "crypto";
import fs from "fs";
import path from "path";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { Router, Request, Response } from "express";
import { requireAdmin } from "../../middleware/auth.js";
import {
  getStorageAdapter,
  S3PrivateStorageAdapter,
} from "../../shared/storage/storage.service.js";
import {
  MAX_PROFILE_PHOTO_BYTES,
  validateProfileImageFile,
} from "../users/imageValidator.service.js";
import {
  changeAdminGuideStatus,
  createAdminCategory,
  createAdminGuide,
  deleteAdminCategory,
  deleteAdminGuide,
  getHelpOverview,
  getPublishedCategoryWithGuides,
  getPublishedGuideBySlug,
  isValidHelpSlug,
  listHelpAuditLogs,
  listPublishedCategories,
  recordHelpImageAudit,
  searchPublishedGuides,
  updateAdminCategory,
  updateAdminGuide,
} from "./help.service.js";
import type { HelpGuideStatus } from "./help.types.js";

export const helpRouter = Router();

const tempHelpUploadDir = path.resolve("storage/tmp_uploads");
const publicUploadsDir = path.resolve("uploads/public");
for (const dir of [tempHelpUploadDir, publicUploadsDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

const helpImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tempHelpUploadDir),
    filename: (_req, _file, cb) => cb(null, `help_${crypto.randomBytes(16).toString("hex")}.tmp`),
  }),
  limits: { fileSize: MAX_PROFILE_PHOTO_BYTES, files: 1 },
});

const helpImageUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "production" ? 60 : 500,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, error: "Too many guide image upload attempts. Please wait." },
});

async function safeUnlink(filePath?: string): Promise<void> {
  if (filePath && fs.existsSync(filePath)) {
    try {
      await fs.promises.unlink(filePath);
    } catch {
      // ignore cleanup error
    }
  }
}

async function cleanupPublicUploadFile(imageUrl: string): Promise<void> {
  const filename = path.basename(imageUrl.split(/[?#]/)[0] || "");
  if (!/^upload-[a-f0-9]{40}\.(?:jpg|jpeg|png|webp)$/i.test(filename)) {
    return;
  }
  if (process.env.NODE_ENV === "production") {
    try {
      const storage = getStorageAdapter();
      await storage.deleteObject(filename);
    } catch {
      // ignore
    }
  } else {
    const localPath = path.join(publicUploadsDir, filename);
    await safeUnlink(localPath);
  }
}

// =========================================================================
// PUBLIC CUSTOMER ENDPOINTS (Published Only)
// =========================================================================

helpRouter.get("/overview", async (_req: Request, res: Response): Promise<void> => {
  try {
    const overview = await getHelpOverview(false);
    res.json({ success: true, ...overview });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/categories", async (_req: Request, res: Response): Promise<void> => {
  try {
    const categories = await listPublishedCategories(false);
    res.json({ success: true, categories });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/categories/:slug", async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    if (!isValidHelpSlug(slug)) {
      res.status(400).json({ success: false, error: "Invalid category slug." });
      return;
    }

    const result = await getPublishedCategoryWithGuides(slug, false);
    if (!result) {
      res.status(404).json({ success: false, error: "Help category not found." });
      return;
    }

    res.json({ success: true, ...result });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/guides", async (req: Request, res: Response): Promise<void> => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const category =
      typeof req.query.category === "string" ? req.query.category.trim().toLowerCase() : undefined;

    if (q.length > 100) {
      res.status(400).json({ success: false, error: "Search query must not exceed 100 characters." });
      return;
    }
    if (category && !isValidHelpSlug(category)) {
      res.status(400).json({ success: false, error: "Invalid category filter." });
      return;
    }

    const result = await searchPublishedGuides(q, category, false);
    res.json({ success: true, guides: result.guides, total: result.total });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/guides/:slug", async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    if (!isValidHelpSlug(slug)) {
      res.status(400).json({ success: false, error: "Invalid guide slug." });
      return;
    }

    const result = await getPublishedGuideBySlug(slug, false);
    if (!result) {
      res.status(404).json({ success: false, error: "Help guide not found." });
      return;
    }

    res.json({ success: true, ...result });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

// =========================================================================
// ADMIN MANAGEMENT ENDPOINTS (Strictly Protected by requireAdmin)
// =========================================================================

helpRouter.get("/admin/overview", requireAdmin, async (_req: Request, res: Response): Promise<void> => {
  try {
    const overview = await getHelpOverview(true);
    res.json({ success: true, ...overview });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/admin/categories", requireAdmin, async (_req: Request, res: Response): Promise<void> => {
  try {
    const categories = await listPublishedCategories(true);
    res.json({ success: true, categories });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/admin/categories/:slug", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    if (!isValidHelpSlug(slug)) {
      res.status(400).json({ success: false, error: "Invalid category slug." });
      return;
    }

    const result = await getPublishedCategoryWithGuides(slug, true);
    if (!result) {
      res.status(404).json({ success: false, error: "Help category not found." });
      return;
    }

    res.json({ success: true, ...result });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.post("/admin/categories", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await createAdminCategory(req.body || {}, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.status(201).json({ success: true, category: result.category });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.patch("/admin/categories/:id", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const categoryId = parseInt(String(req.params.id || ""), 10);
    if (isNaN(categoryId) || categoryId <= 0) {
      res.status(400).json({ success: false, error: "Invalid category ID." });
      return;
    }
    const result = await updateAdminCategory(categoryId, req.body || {}, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, category: result.category });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.delete("/admin/categories/:id", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const categoryId = parseInt(String(req.params.id || ""), 10);
    if (isNaN(categoryId) || categoryId <= 0) {
      res.status(400).json({ success: false, error: "Invalid category ID." });
      return;
    }
    const rawReassign = req.query.reassignTo ?? req.body?.reassignToCategoryId;
    const reassignId = rawReassign ? parseInt(String(rawReassign), 10) : null;
    if (rawReassign && (isNaN(reassignId!) || reassignId! <= 0)) {
      res.status(400).json({ success: false, error: "Invalid reassignment category ID." });
      return;
    }

    const result = await deleteAdminCategory(categoryId, reassignId, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, message: "Help category deleted successfully." });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/admin/guides", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const category =
      typeof req.query.category === "string" && req.query.category.trim() !== "all"
        ? req.query.category.trim().toLowerCase()
        : undefined;
    const platform = typeof req.query.platform === "string" ? req.query.platform.trim() : undefined;
    const status =
      typeof req.query.status === "string" && req.query.status.trim() !== "all"
        ? req.query.status.trim()
        : undefined;
    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : undefined;
    const limit = req.query.limit
      ? Math.min(50, Math.max(1, parseInt(String(req.query.limit), 10) || 15))
      : undefined;

    if (q.length > 100) {
      res.status(400).json({ success: false, error: "Search query must not exceed 100 characters." });
      return;
    }
    if (category && !isValidHelpSlug(category)) {
      res.status(400).json({ success: false, error: "Invalid category filter." });
      return;
    }

    const result = await searchPublishedGuides(q, category, true, { platform, status, page, limit });
    res.json({ success: true, guides: result.guides, total: result.total });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/admin/guides/:slug", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    if (!isValidHelpSlug(slug)) {
      res.status(400).json({ success: false, error: "Invalid guide slug." });
      return;
    }

    const result = await getPublishedGuideBySlug(slug, true);
    if (!result) {
      res.status(404).json({ success: false, error: "Help guide not found." });
      return;
    }

    const auditLogs = result.guide.dbId ? await listHelpAuditLogs(result.guide.dbId, 30) : [];
    res.json({ success: true, ...result, auditLogs });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.post("/admin/guides", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await createAdminGuide(req.body || {}, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.status(201).json({ success: true, guide: result.guide });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.patch("/admin/guides/:id", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const guideId = parseInt(String(req.params.id || ""), 10);
    if (isNaN(guideId) || guideId <= 0) {
      res.status(400).json({ success: false, error: "Invalid guide ID." });
      return;
    }
    const result = await updateAdminGuide(guideId, req.body || {}, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, guide: result.guide });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.patch("/admin/guides/:id/status", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const guideId = parseInt(String(req.params.id || ""), 10);
    if (isNaN(guideId) || guideId <= 0) {
      res.status(400).json({ success: false, error: "Invalid guide ID." });
      return;
    }
    const targetStatus = String(req.body?.status || "").trim() as HelpGuideStatus;
    const note = typeof req.body?.note === "string" ? req.body.note : undefined;

    const result = await changeAdminGuideStatus(guideId, targetStatus, req.user!.id, note);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, guide: result.guide });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.delete("/admin/guides/:id", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const guideId = parseInt(String(req.params.id || ""), 10);
    if (isNaN(guideId) || guideId <= 0) {
      res.status(400).json({ success: false, error: "Invalid guide ID." });
      return;
    }
    const result = await deleteAdminGuide(guideId, req.user!.id);
    if (!result.success) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    for (const imgUrl of result.deletedImages) {
      await cleanupPublicUploadFile(imgUrl);
    }
    res.json({ success: true, message: "Help guide deleted successfully." });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.get("/admin/audit-logs", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const guideId = req.query.guideId ? parseInt(String(req.query.guideId), 10) : undefined;
    if (req.query.guideId && (isNaN(guideId!) || guideId! <= 0)) {
      res.status(400).json({ success: false, error: "Invalid guide ID." });
      return;
    }
    const logs = await listHelpAuditLogs(guideId, 50);
    res.json({ success: true, logs });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

helpRouter.post(
  "/admin/images",
  requireAdmin,
  helpImageUploadLimiter,
  (req: Request, res: Response): void => {
    helpImageUpload.single("file")(req, res, async (multerErr: unknown) => {
      const tempPath = req.file?.path;
      try {
        if (multerErr) {
          await safeUnlink(tempPath);
          const err = multerErr as Error & { code?: string };
          res.status(400).json({
            success: false,
            error:
              err.code === "LIMIT_FILE_SIZE"
                ? "Guide image must not exceed 5 MB."
                : err.message || "Image upload failed.",
          });
          return;
        }

        if (!req.file || !tempPath || !fs.existsSync(tempPath)) {
          await safeUnlink(tempPath);
          res.status(400).json({ success: false, error: "No image file was uploaded." });
          return;
        }

        const buffer = await fs.promises.readFile(tempPath);
        const validation = validateProfileImageFile(
          buffer,
          req.file.originalname,
          req.file.mimetype
        );

        if (!validation.valid || !validation.ext || !validation.verifiedMimeType) {
          await safeUnlink(tempPath);
          res.status(400).json({
            success: false,
            error: validation.error || "Invalid guide image file.",
          });
          return;
        }

        let publicUrl: string;
        if (process.env.NODE_ENV === "production") {
          const storage = getStorageAdapter();
          if (!(storage instanceof S3PrivateStorageAdapter)) {
            throw new Error("Production guide images require S3-compatible storage.");
          }
          const stored = await storage.putPublicImage(buffer, validation.ext, validation.verifiedMimeType);
          publicUrl = `/uploads/public/${stored.storageKey}`;
        } else {
          const filename = `upload-${crypto.randomBytes(20).toString("hex")}${validation.ext}`;
          await fs.promises.writeFile(path.join(publicUploadsDir, filename), buffer, { mode: 0o644 });
          publicUrl = `/uploads/public/${filename}`;
        }

        await recordHelpImageAudit(req.user!.id, "image_uploaded", `Uploaded guide image ${publicUrl}`);
        res.status(201).json({
          success: true,
          url: publicUrl,
          mimeType: validation.verifiedMimeType,
          sizeBytes: buffer.length,
        });
      } catch (err: unknown) {
        console.error("[Help Image Upload Error]:", err);
        if (!res.headersSent) {
          res.status(500).json({ success: false, error: "Failed to store guide image." });
        }
      } finally {
        await safeUnlink(tempPath);
      }
    });
  }
);

helpRouter.delete("/admin/images", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const rawUrl = String(req.body?.url ?? req.query?.url ?? "").trim();
    if (!rawUrl || !rawUrl.startsWith("/uploads/public/")) {
      res.status(400).json({ success: false, error: "Valid public guide image URL is required." });
      return;
    }
    await cleanupPublicUploadFile(rawUrl);
    await recordHelpImageAudit(req.user!.id, "image_removed", `Removed guide image ${rawUrl}`);
    res.json({ success: true, message: "Guide image removed." });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});
