import { Router, Request, Response } from "express";
import {
  getHelpOverview,
  getPublishedCategoryWithGuides,
  getPublishedGuideBySlug,
  isValidHelpSlug,
  listPublishedCategories,
  searchPublishedGuides,
} from "./help.service.js";

export const helpRouter = Router();

/**
 * GET /api/help/overview
 * Public endpoint returning published help categories, popular guides, and recently updated guides.
 */
helpRouter.get("/overview", (_req: Request, res: Response): void => {
  const overview = getHelpOverview();
  res.json({ success: true, ...overview });
});

/**
 * GET /api/help/categories
 * Public endpoint returning all published help categories.
 */
helpRouter.get("/categories", (_req: Request, res: Response): void => {
  const categories = listPublishedCategories();
  res.json({ success: true, categories });
});

/**
 * GET /api/help/categories/:slug
 * Public endpoint returning a published category and its published guides.
 */
helpRouter.get("/categories/:slug", (req: Request, res: Response): void => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  if (!isValidHelpSlug(slug)) {
    res.status(400).json({ success: false, error: "Invalid category slug." });
    return;
  }

  const result = getPublishedCategoryWithGuides(slug);
  if (!result) {
    res.status(404).json({ success: false, error: "Help category not found." });
    return;
  }

  res.json({ success: true, ...result });
});

/**
 * GET /api/help/guides
 * Public endpoint to search or list published guides only.
 */
helpRouter.get("/guides", (req: Request, res: Response): void => {
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const category = typeof req.query.category === "string" ? req.query.category.trim().toLowerCase() : undefined;

  if (q.length > 100) {
    res.status(400).json({ success: false, error: "Search query must not exceed 100 characters." });
    return;
  }

  if (category && !isValidHelpSlug(category)) {
    res.status(400).json({ success: false, error: "Invalid category filter." });
    return;
  }

  const guides = searchPublishedGuides(q, category);
  res.json({ success: true, guides, total: guides.length });
});

/**
 * GET /api/help/guides/:slug
 * Public endpoint returning a single published guide. Draft/unpublished guides strictly return 404.
 */
helpRouter.get("/guides/:slug", (req: Request, res: Response): void => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  if (!isValidHelpSlug(slug)) {
    res.status(400).json({ success: false, error: "Invalid guide slug." });
    return;
  }

  const result = getPublishedGuideBySlug(slug);
  if (!result) {
    res.status(404).json({ success: false, error: "Help guide not found." });
    return;
  }

  res.json({ success: true, ...result });
});
