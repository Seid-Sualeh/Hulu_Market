import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { HELP_CATEGORIES, HELP_GUIDES } from "./help.data.js";
import {
  isSafeExternalUrl,
  isSafeHelpImageUrl,
  sanitizeHelpText,
  type HelpAuditLog,
  type HelpCategory,
  type HelpCategoryStatus,
  type HelpFaqItem,
  type HelpGuide,
  type HelpGuideStatus,
  type HelpGuideSummary,
  type HelpImage,
  type HelpReferenceLink,
  type HelpStep,
  type HelpTroubleshootingItem,
} from "./help.types.js";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VALID_GUIDE_STATUSES = new Set<HelpGuideStatus>([
  "draft",
  "pending_review",
  "published",
  "unpublished",
  "archived",
]);
const VALID_CATEGORY_STATUSES = new Set<HelpCategoryStatus>(["published", "inactive"]);

let seedPromise: Promise<void> | null = null;

export function isValidHelpSlug(slug: string): boolean {
  return typeof slug === "string" && slug.length > 0 && slug.length <= 120 && SLUG_REGEX.test(slug);
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatDateYmd(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const str = String(val);
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return str.slice(0, 10);
}

/**
 * Ensures initial Phase 1 categories and Phase 2 guides exist in MySQL.
 * Uses INSERT IGNORE so admin edits in the database are never overwritten.
 */
export async function ensureHelpSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const conn = await pool.getConnection();
    try {
      for (const cat of HELP_CATEGORIES) {
        await conn.query(
          `INSERT IGNORE INTO help_categories (title, slug, description, icon, status, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            cat.title,
            cat.slug,
            cat.description,
            cat.icon,
            cat.status === "published" ? "published" : "inactive",
            cat.order,
          ]
        );
      }

      for (const g of HELP_GUIDES) {
        await conn.query(
          `INSERT IGNORE INTO help_guides (
            title, slug, short_description, category_slug, platform, overview,
            before_you_start_json, steps_json, secondary_steps_title, secondary_steps_json,
            images_json, warnings_json, buyer_verification_json, seller_responsibilities_json,
            troubleshooting_json, faqs_json, official_links_json, keywords_json,
            needs_admin_review_json, popular, status, last_verified
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            g.title,
            g.slug,
            g.shortDescription,
            g.categorySlug,
            g.platform || null,
            g.overview,
            JSON.stringify(g.beforeYouStart || []),
            JSON.stringify(g.steps || []),
            g.secondaryStepsTitle || null,
            g.secondarySteps ? JSON.stringify(g.secondarySteps) : null,
            JSON.stringify(g.images || []),
            JSON.stringify(g.warnings || []),
            g.buyerVerification ? JSON.stringify(g.buyerVerification) : null,
            g.sellerResponsibilities ? JSON.stringify(g.sellerResponsibilities) : null,
            JSON.stringify(g.troubleshooting || []),
            g.faqs ? JSON.stringify(g.faqs) : null,
            JSON.stringify(g.officialLinks || []),
            JSON.stringify(g.keywords || []),
            g.needsAdminReview ? JSON.stringify(g.needsAdminReview) : null,
            Boolean(g.popular),
            g.status,
            g.lastVerified || g.lastUpdated || null,
          ]
        );
      }
    } finally {
      conn.release();
    }
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}

function mapCategoryRow(row: RowDataPacket): HelpCategory & { guideCount: number } {
  return {
    id: String(row.id),
    dbId: Number(row.id),
    title: sanitizeHelpText(String(row.title || "")),
    slug: String(row.slug || ""),
    description: sanitizeHelpText(String(row.description || "")),
    icon: sanitizeHelpText(String(row.icon || "HelpCircle")),
    status: (row.status === "inactive" ? "inactive" : "published") as HelpCategoryStatus,
    order: Number(row.sort_order ?? 1),
    guideCount: Number(row.guide_count ?? 0),
  };
}

function mapGuideSummaryRow(row: RowDataPacket, includeStatus = false): HelpGuideSummary {
  const summary: HelpGuideSummary = {
    id: String(row.id),
    dbId: Number(row.id),
    title: sanitizeHelpText(String(row.title || "")),
    slug: String(row.slug || ""),
    shortDescription: sanitizeHelpText(String(row.short_description || "")),
    categorySlug: String(row.category_slug || ""),
    categoryName: sanitizeHelpText(String(row.category_name || row.category_slug || "")),
    platform: row.platform ? sanitizeHelpText(String(row.platform)) : undefined,
    lastUpdated: formatDateYmd(row.updated_at),
    lastVerified: row.last_verified ? String(row.last_verified) : undefined,
    popular: Boolean(row.popular),
  };
  if (includeStatus) {
    summary.status = row.status as HelpGuideStatus;
  }
  return summary;
}

function mapGuideFullRow(row: RowDataPacket, includeAdminFields = false): HelpGuide {
  const beforeYouStart = safeParseJson<string[]>(row.before_you_start_json, []).map(sanitizeHelpText);
  const steps = safeParseJson<HelpStep[]>(row.steps_json, []).map((s, idx) => ({
    stepNumber: Number(s.stepNumber) || idx + 1,
    title: sanitizeHelpText(s.title),
    description: sanitizeHelpText(s.description),
    tip: s.tip ? sanitizeHelpText(s.tip) : undefined,
  }));
  const secondaryStepsRaw = safeParseJson<HelpStep[] | null>(row.secondary_steps_json, null);
  const secondarySteps = secondaryStepsRaw
    ? secondaryStepsRaw.map((s, idx) => ({
        stepNumber: Number(s.stepNumber) || idx + 1,
        title: sanitizeHelpText(s.title),
        description: sanitizeHelpText(s.description),
        tip: s.tip ? sanitizeHelpText(s.tip) : undefined,
      }))
    : undefined;
  const images = safeParseJson<HelpImage[]>(row.images_json, [])
    .filter((img) => img?.src && isSafeHelpImageUrl(img.src))
    .map((img) => ({
      src: img.src.trim(),
      alt: sanitizeHelpText(img.alt),
      caption: sanitizeHelpText(img.caption),
    }));
  const warnings = safeParseJson<string[]>(row.warnings_json, []).map(sanitizeHelpText);
  const buyerVerificationRaw = safeParseJson<string[] | null>(row.buyer_verification_json, null);
  const sellerRespRaw = safeParseJson<string[] | null>(row.seller_responsibilities_json, null);
  const troubleshooting = safeParseJson<HelpTroubleshootingItem[]>(row.troubleshooting_json, []).map((t) => ({
    problem: sanitizeHelpText(t.problem),
    solution: sanitizeHelpText(t.solution),
  }));
  const faqsRaw = safeParseJson<HelpFaqItem[] | null>(row.faqs_json, null);
  const officialLinks = safeParseJson<HelpReferenceLink[]>(row.official_links_json, [])
    .filter((l) => l?.url && isSafeExternalUrl(l.url))
    .map((l) => ({
      label: sanitizeHelpText(l.label),
      url: l.url.trim(),
    }));
  const keywords = safeParseJson<string[]>(row.keywords_json, []).map(sanitizeHelpText);
  const needsAdminReviewRaw = safeParseJson<string[] | null>(row.needs_admin_review_json, null);

  const guide: HelpGuide = {
    id: String(row.id),
    dbId: Number(row.id),
    title: sanitizeHelpText(String(row.title || "")),
    slug: String(row.slug || ""),
    shortDescription: sanitizeHelpText(String(row.short_description || "")),
    categorySlug: String(row.category_slug || ""),
    categoryName: sanitizeHelpText(String(row.category_name || row.category_slug || "")),
    platform: row.platform ? sanitizeHelpText(String(row.platform)) : undefined,
    overview: sanitizeHelpText(String(row.overview || "")),
    beforeYouStart,
    steps,
    secondaryStepsTitle: row.secondary_steps_title ? sanitizeHelpText(String(row.secondary_steps_title)) : undefined,
    secondarySteps,
    images,
    warnings,
    buyerVerification: buyerVerificationRaw ? buyerVerificationRaw.map(sanitizeHelpText) : undefined,
    sellerResponsibilities: sellerRespRaw ? sellerRespRaw.map(sanitizeHelpText) : undefined,
    troubleshooting,
    faqs: faqsRaw
      ? faqsRaw.map((f) => ({
          question: sanitizeHelpText(f.question),
          answer: sanitizeHelpText(f.answer),
        }))
      : undefined,
    officialLinks,
    lastUpdated: formatDateYmd(row.updated_at),
    lastVerified: row.last_verified ? String(row.last_verified) : undefined,
    status: row.status as HelpGuideStatus,
    keywords,
    popular: Boolean(row.popular),
  };

  if (includeAdminFields) {
    guide.needsAdminReview = needsAdminReviewRaw ? needsAdminReviewRaw.map(sanitizeHelpText) : [];
    guide.createdBy = row.created_by ? Number(row.created_by) : null;
    guide.updatedBy = row.updated_by ? Number(row.updated_by) : null;
    guide.publishedBy = row.published_by ? Number(row.published_by) : null;
    guide.publishedAt = row.published_at ? new Date(row.published_at).toISOString() : null;
  }

  return guide;
}

// ============================================================================
// PUBLIC / ADMIN READ SERVICES
// ============================================================================

export async function listPublishedCategories(
  includeDraftsForAdmin = false
): Promise<Array<HelpCategory & { guideCount: number }>> {
  await ensureHelpSeeded();
  const catWhere = includeDraftsForAdmin ? "" : "WHERE c.status = 'published'";
  const guideJoinCond = includeDraftsForAdmin
    ? "g.category_slug = c.slug"
    : "g.category_slug = c.slug AND g.status = 'published'";

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT c.*, COUNT(g.id) AS guide_count
     FROM help_categories c
     LEFT JOIN help_guides g ON ${guideJoinCond}
     ${catWhere}
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.id ASC`
  );
  return rows.map(mapCategoryRow);
}

export async function getPublishedCategoryWithGuides(
  slug: string,
  includeDraftsForAdmin = false
): Promise<{ category: HelpCategory & { guideCount: number }; guides: HelpGuideSummary[] } | null> {
  if (!isValidHelpSlug(slug)) return null;
  await ensureHelpSeeded();

  const catSql = includeDraftsForAdmin
    ? "SELECT c.*, 0 AS guide_count FROM help_categories c WHERE c.slug = ? LIMIT 1"
    : "SELECT c.*, 0 AS guide_count FROM help_categories c WHERE c.slug = ? AND c.status = 'published' LIMIT 1";
  const [catRows] = await pool.query<RowDataPacket[]>(catSql, [slug]);
  if (catRows.length === 0) return null;

  const guideSql = includeDraftsForAdmin
    ? `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.category_slug = ?
       ORDER BY g.updated_at DESC, g.id DESC`
    : `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.category_slug = ? AND g.status = 'published' AND c.status = 'published'
       ORDER BY g.updated_at DESC, g.id DESC`;
  const [guideRows] = await pool.query<RowDataPacket[]>(guideSql, [slug]);

  const category = mapCategoryRow(catRows[0]);
  category.guideCount = guideRows.length;

  return {
    category,
    guides: guideRows.map((r) => mapGuideSummaryRow(r, includeDraftsForAdmin)),
  };
}

export async function getHelpOverview(includeDraftsForAdmin = false): Promise<{
  categories: Array<HelpCategory & { guideCount: number }>;
  popularGuides: HelpGuideSummary[];
  recentGuides: HelpGuideSummary[];
  stats?: {
    totalGuides: number;
    publishedGuides: number;
    draftGuides: number;
    pendingReviewGuides: number;
    unpublishedGuides: number;
    archivedGuides: number;
    totalCategories: number;
  };
}> {
  await ensureHelpSeeded();
  const categories = await listPublishedCategories(includeDraftsForAdmin);

  const whereClause = includeDraftsForAdmin
    ? ""
    : "WHERE g.status = 'published' AND c.status = 'published'";

  const [popRows] = await pool.query<RowDataPacket[]>(
    `SELECT g.*, c.title AS category_name
     FROM help_guides g
     JOIN help_categories c ON g.category_slug = c.slug
     ${whereClause ? `${whereClause} AND g.popular = TRUE` : "WHERE g.popular = TRUE"}
     ORDER BY g.updated_at DESC, g.id DESC
     LIMIT 6`
  );

  const [recRows] = await pool.query<RowDataPacket[]>(
    `SELECT g.*, c.title AS category_name
     FROM help_guides g
     JOIN help_categories c ON g.category_slug = c.slug
     ${whereClause}
     ORDER BY g.updated_at DESC, g.id DESC
     LIMIT 6`
  );

  if (!includeDraftsForAdmin) {
    return {
      categories,
      popularGuides: popRows.map((r) => mapGuideSummaryRow(r, false)),
      recentGuides: recRows.map((r) => mapGuideSummaryRow(r, false)),
    };
  }

  const [statRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS totalGuides,
       SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS publishedGuides,
       SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draftGuides,
       SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) AS pendingReviewGuides,
       SUM(CASE WHEN status = 'unpublished' THEN 1 ELSE 0 END) AS unpublishedGuides,
       SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archivedGuides
     FROM help_guides`
  );
  const s = statRows[0] || {};

  return {
    categories,
    popularGuides: popRows.map((r) => mapGuideSummaryRow(r, true)),
    recentGuides: recRows.map((r) => mapGuideSummaryRow(r, true)),
    stats: {
      totalGuides: Number(s.totalGuides || 0),
      publishedGuides: Number(s.publishedGuides || 0),
      draftGuides: Number(s.draftGuides || 0),
      pendingReviewGuides: Number(s.pendingReviewGuides || 0),
      unpublishedGuides: Number(s.unpublishedGuides || 0),
      archivedGuides: Number(s.archivedGuides || 0),
      totalCategories: categories.length,
    },
  };
}

export async function getPublishedGuideBySlug(
  slug: string,
  includeDraftsForAdmin = false
): Promise<{ guide: HelpGuide; relatedGuides: HelpGuideSummary[] } | null> {
  if (!isValidHelpSlug(slug)) return null;
  await ensureHelpSeeded();

  const sql = includeDraftsForAdmin
    ? `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.slug = ?
       LIMIT 1`
    : `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.slug = ? AND g.status = 'published' AND c.status = 'published'
       LIMIT 1`;

  const [rows] = await pool.query<RowDataPacket[]>(sql, [slug]);
  if (rows.length === 0) return null;

  const guide = mapGuideFullRow(rows[0], includeDraftsForAdmin);

  const relSql = includeDraftsForAdmin
    ? `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.category_slug = ? AND g.slug <> ?
       ORDER BY g.updated_at DESC
       LIMIT 4`
    : `SELECT g.*, c.title AS category_name
       FROM help_guides g
       JOIN help_categories c ON g.category_slug = c.slug
       WHERE g.category_slug = ? AND g.slug <> ? AND g.status = 'published' AND c.status = 'published'
       ORDER BY g.updated_at DESC
       LIMIT 4`;

  const [relRows] = await pool.query<RowDataPacket[]>(relSql, [guide.categorySlug, guide.slug]);

  return {
    guide,
    relatedGuides: relRows.map((r) => mapGuideSummaryRow(r, includeDraftsForAdmin)),
  };
}

export async function searchPublishedGuides(
  rawQuery: string,
  categorySlug?: string,
  includeDraftsForAdmin = false,
  filters?: { platform?: string; status?: string; page?: number; limit?: number }
): Promise<{ guides: HelpGuideSummary[]; total: number }> {
  await ensureHelpSeeded();
  const cleanQuery = sanitizeHelpText(rawQuery).slice(0, 100).toLowerCase();

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!includeDraftsForAdmin) {
    conditions.push("g.status = 'published'");
    conditions.push("c.status = 'published'");
  } else if (filters?.status && VALID_GUIDE_STATUSES.has(filters.status as HelpGuideStatus)) {
    conditions.push("g.status = ?");
    params.push(filters.status);
  }

  if (categorySlug && isValidHelpSlug(categorySlug)) {
    conditions.push("g.category_slug = ?");
    params.push(categorySlug);
  }

  if (filters?.platform && filters.platform !== "all") {
    conditions.push("LOWER(g.platform) = LOWER(?)");
    params.push(sanitizeHelpText(filters.platform));
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT g.*, c.title AS category_name
     FROM help_guides g
     JOIN help_categories c ON g.category_slug = c.slug
     ${where}
     ORDER BY g.updated_at DESC, g.id DESC`,
    params
  );

  let matched = rows;
  if (cleanQuery) {
    const terms = cleanQuery.split(/\s+/).filter(Boolean);
    matched = rows.filter((row) => {
      const keywords = safeParseJson<string[]>(row.keywords_json, []);
      const haystack = [
        String(row.title || ""),
        String(row.short_description || ""),
        String(row.category_name || ""),
        String(row.platform || ""),
        ...keywords,
      ]
        .join(" ")
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }

  const total = matched.length;
  if (filters?.page && filters?.limit) {
    const offset = (filters.page - 1) * filters.limit;
    matched = matched.slice(offset, offset + filters.limit);
  }

  return {
    guides: matched.map((r) => mapGuideSummaryRow(r, includeDraftsForAdmin)),
    total,
  };
}

// ============================================================================
// ADMIN WRITE & AUDIT SERVICES (PHASE 3)
// ============================================================================

async function recordAudit(
  db: PoolConnection | typeof pool,
  entry: {
    guideId?: number | null;
    categoryId?: number | null;
    actorId: number;
    action: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    note?: string | null;
  }
) {
  await db.query(
    `INSERT INTO help_guide_audit_logs (guide_id, category_id, actor_id, action, from_status, to_status, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.guideId ?? null,
      entry.categoryId ?? null,
      entry.actorId,
      entry.action,
      entry.fromStatus ?? null,
      entry.toStatus ?? null,
      entry.note ? sanitizeHelpText(entry.note).slice(0, 1000) : null,
    ]
  );
}

export interface GuidePayloadInput {
  title?: unknown;
  slug?: unknown;
  shortDescription?: unknown;
  categorySlug?: unknown;
  platform?: unknown;
  overview?: unknown;
  beforeYouStart?: unknown;
  steps?: unknown;
  secondaryStepsTitle?: unknown;
  secondarySteps?: unknown;
  images?: unknown;
  warnings?: unknown;
  buyerVerification?: unknown;
  sellerResponsibilities?: unknown;
  troubleshooting?: unknown;
  faqs?: unknown;
  officialLinks?: unknown;
  keywords?: unknown;
  needsAdminReview?: unknown;
  lastVerified?: unknown;
  popular?: unknown;
  status?: unknown;
}

function validateAndSanitizeGuideInput(
  body: GuidePayloadInput,
  requirePublishReadiness: boolean
): { valid: true; data: Omit<HelpGuide, "id" | "categoryName" | "lastUpdated"> } | { valid: false; error: string } {
  const title = sanitizeHelpText(String(body.title || ""));
  const slug = sanitizeHelpText(String(body.slug || "")).toLowerCase();
  const shortDescription = sanitizeHelpText(String(body.shortDescription || ""));
  const categorySlug = sanitizeHelpText(String(body.categorySlug || "")).toLowerCase();
  const platform = body.platform ? sanitizeHelpText(String(body.platform)).slice(0, 60) : undefined;
  const overview = sanitizeHelpText(String(body.overview || ""));

  if (!title || title.length < 3 || title.length > 200) {
    return { valid: false, error: "Title must be between 3 and 200 characters." };
  }
  if (!isValidHelpSlug(slug)) {
    return { valid: false, error: "Slug must contain lowercase letters, numbers, and hyphens only." };
  }
  if (!shortDescription || shortDescription.length < 10) {
    return { valid: false, error: "Short description must be at least 10 characters." };
  }
  if (!isValidHelpSlug(categorySlug)) {
    return { valid: false, error: "Valid category slug is required." };
  }

  const status = (typeof body.status === "string" && VALID_GUIDE_STATUSES.has(body.status as HelpGuideStatus)
    ? body.status
    : "draft") as HelpGuideStatus;

  const beforeYouStart = Array.isArray(body.beforeYouStart)
    ? body.beforeYouStart.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : [];

  const steps: HelpStep[] = Array.isArray(body.steps)
    ? body.steps
        .map((s: any, idx: number) => ({
          stepNumber: Number(s?.stepNumber) || idx + 1,
          title: sanitizeHelpText(String(s?.title || "")),
          description: sanitizeHelpText(String(s?.description || "")),
          tip: s?.tip ? sanitizeHelpText(String(s.tip)) : undefined,
        }))
        .filter((s) => s.title && s.description)
    : [];

  const secondaryStepsTitle = body.secondaryStepsTitle
    ? sanitizeHelpText(String(body.secondaryStepsTitle)).slice(0, 200)
    : undefined;

  const secondarySteps: HelpStep[] | undefined = Array.isArray(body.secondarySteps)
    ? body.secondarySteps
        .map((s: any, idx: number) => ({
          stepNumber: Number(s?.stepNumber) || idx + 1,
          title: sanitizeHelpText(String(s?.title || "")),
          description: sanitizeHelpText(String(s?.description || "")),
          tip: s?.tip ? sanitizeHelpText(String(s.tip)) : undefined,
        }))
        .filter((s) => s.title && s.description)
    : undefined;

  const images: HelpImage[] = [];
  if (Array.isArray(body.images)) {
    for (const img of body.images as any[]) {
      const src = String(img?.src || "").trim();
      if (!src) continue;
      if (!isSafeHelpImageUrl(src)) {
        return { valid: false, error: `Invalid or unsafe image URL: ${src.slice(0, 80)}` };
      }
      images.push({
        src,
        alt: sanitizeHelpText(String(img?.alt || "Guide illustration")),
        caption: sanitizeHelpText(String(img?.caption || "")),
      });
    }
  }

  const officialLinks: HelpReferenceLink[] = [];
  if (Array.isArray(body.officialLinks)) {
    for (const link of body.officialLinks as any[]) {
      const url = String(link?.url || "").trim();
      const label = sanitizeHelpText(String(link?.label || ""));
      if (!url && !label) continue;
      if (!isSafeExternalUrl(url)) {
        return { valid: false, error: `Official reference link must use HTTPS: ${url.slice(0, 80)}` };
      }
      officialLinks.push({ label: label || url, url });
    }
  }

  const warnings = Array.isArray(body.warnings)
    ? body.warnings.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : [];
  const buyerVerification = Array.isArray(body.buyerVerification)
    ? body.buyerVerification.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : undefined;
  const sellerResponsibilities = Array.isArray(body.sellerResponsibilities)
    ? body.sellerResponsibilities.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : undefined;
  const troubleshooting: HelpTroubleshootingItem[] = Array.isArray(body.troubleshooting)
    ? body.troubleshooting
        .map((t: any) => ({
          problem: sanitizeHelpText(String(t?.problem || "")),
          solution: sanitizeHelpText(String(t?.solution || "")),
        }))
        .filter((t) => t.problem && t.solution)
    : [];
  const faqs: HelpFaqItem[] | undefined = Array.isArray(body.faqs)
    ? body.faqs
        .map((f: any) => ({
          question: sanitizeHelpText(String(f?.question || "")),
          answer: sanitizeHelpText(String(f?.answer || "")),
        }))
        .filter((f) => f.question && f.answer)
    : undefined;
  const keywords = Array.isArray(body.keywords)
    ? body.keywords.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : [];
  const needsAdminReview = Array.isArray(body.needsAdminReview)
    ? body.needsAdminReview.map((x) => sanitizeHelpText(String(x))).filter(Boolean)
    : undefined;

  if ((requirePublishReadiness || status === "published") && (!overview || steps.length === 0)) {
    return {
      valid: false,
      error: "Publishing a guide requires an overview/introduction and at least one numbered instruction step.",
    };
  }

  return {
    valid: true,
    data: {
      title,
      slug,
      shortDescription,
      categorySlug,
      platform,
      overview,
      beforeYouStart,
      steps,
      secondaryStepsTitle,
      secondarySteps: secondarySteps && secondarySteps.length > 0 ? secondarySteps : undefined,
      images,
      warnings,
      buyerVerification: buyerVerification && buyerVerification.length > 0 ? buyerVerification : undefined,
      sellerResponsibilities:
        sellerResponsibilities && sellerResponsibilities.length > 0 ? sellerResponsibilities : undefined,
      troubleshooting,
      faqs: faqs && faqs.length > 0 ? faqs : undefined,
      officialLinks,
      keywords,
      needsAdminReview,
      lastVerified: body.lastVerified ? sanitizeHelpText(String(body.lastVerified)).slice(0, 32) : undefined,
      popular: Boolean(body.popular),
      status,
    },
  };
}

export async function createAdminGuide(
  body: GuidePayloadInput,
  actorId: number
): Promise<{ success: true; guide: HelpGuide } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const parsed = validateAndSanitizeGuideInput(body, false);
  if (!parsed.valid) return { success: false, status: 400, error: parsed.error };
  const d = parsed.data;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [catRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, slug FROM help_categories WHERE slug = ? LIMIT 1",
      [d.categorySlug]
    );
    if (catRows.length === 0) {
      await conn.rollback();
      return { success: false, status: 400, error: `Category '${d.categorySlug}' does not exist.` };
    }

    const [dupRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM help_guides WHERE slug = ? LIMIT 1",
      [d.slug]
    );
    if (dupRows.length > 0) {
      await conn.rollback();
      return { success: false, status: 409, error: `A guide with slug '${d.slug}' already exists.` };
    }

    const isPublishing = d.status === "published";
    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO help_guides (
        title, slug, short_description, category_slug, platform, overview,
        before_you_start_json, steps_json, secondary_steps_title, secondary_steps_json,
        images_json, warnings_json, buyer_verification_json, seller_responsibilities_json,
        troubleshooting_json, faqs_json, official_links_json, keywords_json,
        needs_admin_review_json, popular, status, last_verified,
        created_by, updated_by, published_by, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.title,
        d.slug,
        d.shortDescription,
        d.categorySlug,
        d.platform || null,
        d.overview,
        JSON.stringify(d.beforeYouStart),
        JSON.stringify(d.steps),
        d.secondaryStepsTitle || null,
        d.secondarySteps ? JSON.stringify(d.secondarySteps) : null,
        JSON.stringify(d.images),
        JSON.stringify(d.warnings),
        d.buyerVerification ? JSON.stringify(d.buyerVerification) : null,
        d.sellerResponsibilities ? JSON.stringify(d.sellerResponsibilities) : null,
        JSON.stringify(d.troubleshooting),
        d.faqs ? JSON.stringify(d.faqs) : null,
        JSON.stringify(d.officialLinks),
        JSON.stringify(d.keywords),
        d.needsAdminReview ? JSON.stringify(d.needsAdminReview) : null,
        d.popular,
        d.status,
        d.lastVerified || null,
        actorId,
        actorId,
        isPublishing ? actorId : null,
        isPublishing ? new Date() : null,
      ]
    );

    const guideId = res.insertId;
    await recordAudit(conn, {
      guideId,
      actorId,
      action: isPublishing ? "created_and_published" : "created",
      fromStatus: null,
      toStatus: d.status,
      note: `Created guide "${d.title}"`,
    });

    await conn.commit();

    const fetched = await getPublishedGuideBySlug(d.slug, true);
    return { success: true, guide: fetched!.guide };
  } catch (err: unknown) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function updateAdminGuide(
  guideId: number,
  body: GuidePayloadInput,
  actorId: number
): Promise<{ success: true; guide: HelpGuide } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const parsed = validateAndSanitizeGuideInput(body, false);
  if (!parsed.valid) return { success: false, status: 400, error: parsed.error };
  const d = parsed.data;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM help_guides WHERE id = ? LIMIT 1 FOR UPDATE",
      [guideId]
    );
    if (existingRows.length === 0) {
      await conn.rollback();
      return { success: false, status: 404, error: "Help guide not found." };
    }
    const existing = existingRows[0];

    const [catRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM help_categories WHERE slug = ? LIMIT 1",
      [d.categorySlug]
    );
    if (catRows.length === 0) {
      await conn.rollback();
      return { success: false, status: 400, error: `Category '${d.categorySlug}' does not exist.` };
    }

    const [dupRows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM help_guides WHERE slug = ? AND id <> ? LIMIT 1",
      [d.slug, guideId]
    );
    if (dupRows.length > 0) {
      await conn.rollback();
      return { success: false, status: 409, error: `Another guide already uses slug '${d.slug}'.` };
    }

    const isBecomingPublished = existing.status !== "published" && d.status === "published";
    await conn.query(
      `UPDATE help_guides SET
        title = ?, slug = ?, short_description = ?, category_slug = ?, platform = ?, overview = ?,
        before_you_start_json = ?, steps_json = ?, secondary_steps_title = ?, secondary_steps_json = ?,
        images_json = ?, warnings_json = ?, buyer_verification_json = ?, seller_responsibilities_json = ?,
        troubleshooting_json = ?, faqs_json = ?, official_links_json = ?, keywords_json = ?,
        needs_admin_review_json = ?, popular = ?, status = ?, last_verified = ?,
        updated_by = ?,
        published_by = COALESCE(?, published_by),
        published_at = COALESCE(?, published_at)
       WHERE id = ?`,
      [
        d.title,
        d.slug,
        d.shortDescription,
        d.categorySlug,
        d.platform || null,
        d.overview,
        JSON.stringify(d.beforeYouStart),
        JSON.stringify(d.steps),
        d.secondaryStepsTitle || null,
        d.secondarySteps ? JSON.stringify(d.secondarySteps) : null,
        JSON.stringify(d.images),
        JSON.stringify(d.warnings),
        d.buyerVerification ? JSON.stringify(d.buyerVerification) : null,
        d.sellerResponsibilities ? JSON.stringify(d.sellerResponsibilities) : null,
        JSON.stringify(d.troubleshooting),
        d.faqs ? JSON.stringify(d.faqs) : null,
        JSON.stringify(d.officialLinks),
        JSON.stringify(d.keywords),
        d.needsAdminReview ? JSON.stringify(d.needsAdminReview) : null,
        d.popular,
        d.status,
        d.lastVerified || null,
        actorId,
        isBecomingPublished ? actorId : null,
        isBecomingPublished ? new Date() : null,
        guideId,
      ]
    );

    await recordAudit(conn, {
      guideId,
      actorId,
      action: existing.status !== d.status ? `updated_and_${d.status}` : "updated",
      fromStatus: existing.status,
      toStatus: d.status,
      note: `Updated guide "${d.title}"`,
    });

    await conn.commit();

    const fetched = await getPublishedGuideBySlug(d.slug, true);
    return { success: true, guide: fetched!.guide };
  } catch (err: unknown) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function changeAdminGuideStatus(
  guideId: number,
  targetStatus: HelpGuideStatus,
  actorId: number,
  note?: string
): Promise<{ success: true; guide: HelpGuide } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  if (!VALID_GUIDE_STATUSES.has(targetStatus)) {
    return { success: false, status: 400, error: "Invalid target status." };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM help_guides WHERE id = ? LIMIT 1 FOR UPDATE",
      [guideId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return { success: false, status: 404, error: "Help guide not found." };
    }
    const existing = rows[0];

    if (targetStatus === "published") {
      const steps = safeParseJson<HelpStep[]>(existing.steps_json, []);
      if (!existing.title || !existing.short_description || !existing.overview || steps.length === 0) {
        await conn.rollback();
        return {
          success: false,
          status: 400,
          error: "Cannot publish guide: title, short description, overview, and at least one step are required.",
        };
      }
    }

    if (targetStatus === "published") {
      await conn.query(
        `UPDATE help_guides
         SET status = 'published', updated_by = ?, published_by = ?, published_at = NOW()
         WHERE id = ?`,
        [actorId, actorId, guideId]
      );
    } else {
      await conn.query(
        `UPDATE help_guides
         SET status = ?, updated_by = ?
         WHERE id = ?`,
        [targetStatus, actorId, guideId]
      );
    }

    const actionMap: Record<HelpGuideStatus, string> = {
      draft: "moved_to_draft",
      pending_review: "submitted_for_review",
      published: "published",
      unpublished: "unpublished",
      archived: "archived",
    };

    await recordAudit(conn, {
      guideId,
      actorId,
      action: actionMap[targetStatus],
      fromStatus: existing.status,
      toStatus: targetStatus,
      note: note || `Status changed from ${existing.status} to ${targetStatus}`,
    });

    await conn.commit();

    const fetched = await getPublishedGuideBySlug(String(existing.slug), true);
    return { success: true, guide: fetched!.guide };
  } catch (err: unknown) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteAdminGuide(
  guideId: number,
  actorId: number
): Promise<{ success: true; deletedImages: string[] } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id, title, status, images_json FROM help_guides WHERE id = ? LIMIT 1 FOR UPDATE",
      [guideId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return { success: false, status: 404, error: "Help guide not found." };
    }
    const g = rows[0];
    if (g.status === "published") {
      await conn.rollback();
      return {
        success: false,
        status: 400,
        error: "Published guides cannot be deleted directly. Unpublish or archive the guide first.",
      };
    }

    const images = safeParseJson<HelpImage[]>(g.images_json, []).map((i) => i.src);
    await conn.query("DELETE FROM help_guides WHERE id = ?", [guideId]);

    await recordAudit(conn, {
      guideId,
      actorId,
      action: "deleted",
      fromStatus: g.status,
      toStatus: null,
      note: `Deleted guide "${g.title}"`,
    });

    await conn.commit();
    return { success: true, deletedImages: images };
  } catch (err: unknown) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function createAdminCategory(
  body: { title?: unknown; slug?: unknown; description?: unknown; icon?: unknown; order?: unknown; status?: unknown },
  actorId: number
): Promise<{ success: true; category: HelpCategory & { guideCount: number } } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const title = sanitizeHelpText(String(body.title || ""));
  const slug = sanitizeHelpText(String(body.slug || "")).toLowerCase();
  const description = sanitizeHelpText(String(body.description || ""));
  const icon = sanitizeHelpText(String(body.icon || "HelpCircle")).slice(0, 60) || "HelpCircle";
  const sortOrder = Number.isFinite(Number(body.order)) ? Math.max(1, Math.round(Number(body.order))) : 10;
  const status = (body.status === "inactive" ? "inactive" : "published") as HelpCategoryStatus;

  if (!title || title.length < 2 || title.length > 150) {
    return { success: false, status: 400, error: "Category title must be between 2 and 150 characters." };
  }
  if (!isValidHelpSlug(slug)) {
    return { success: false, status: 400, error: "Invalid category slug format." };
  }
  if (!description || description.length < 5) {
    return { success: false, status: 400, error: "Category description must be at least 5 characters." };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [dup] = await conn.query<RowDataPacket[]>("SELECT id FROM help_categories WHERE slug = ? LIMIT 1", [slug]);
    if (dup.length > 0) {
      await conn.rollback();
      return { success: false, status: 409, error: `Category slug '${slug}' already exists.` };
    }

    const [res] = await conn.query<ResultSetHeader>(
      `INSERT INTO help_categories (title, slug, description, icon, status, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [title, slug, description, icon, status, sortOrder]
    );
    await recordAudit(conn, {
      categoryId: res.insertId,
      actorId,
      action: "category_created",
      toStatus: status,
      note: `Created category "${title}"`,
    });
    await conn.commit();

    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT *, 0 AS guide_count FROM help_categories WHERE id = ? LIMIT 1",
      [res.insertId]
    );
    return { success: true, category: mapCategoryRow(rows[0]) };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function updateAdminCategory(
  categoryId: number,
  body: { title?: unknown; description?: unknown; icon?: unknown; order?: unknown; status?: unknown },
  actorId: number
): Promise<{ success: true; category: HelpCategory & { guideCount: number } } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existingRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM help_categories WHERE id = ? LIMIT 1 FOR UPDATE",
      [categoryId]
    );
    if (existingRows.length === 0) {
      await conn.rollback();
      return { success: false, status: 404, error: "Help category not found." };
    }
    const existing = existingRows[0];

    const title = body.title !== undefined ? sanitizeHelpText(String(body.title)) : String(existing.title);
    const description =
      body.description !== undefined ? sanitizeHelpText(String(body.description)) : String(existing.description);
    const icon = body.icon !== undefined ? sanitizeHelpText(String(body.icon)).slice(0, 60) : String(existing.icon);
    const sortOrder =
      body.order !== undefined && Number.isFinite(Number(body.order))
        ? Math.max(1, Math.round(Number(body.order)))
        : Number(existing.sort_order);
    const status =
      body.status !== undefined && VALID_CATEGORY_STATUSES.has(body.status as HelpCategoryStatus)
        ? (body.status as HelpCategoryStatus)
        : (existing.status as HelpCategoryStatus);

    if (!title || title.length < 2 || title.length > 150) {
      await conn.rollback();
      return { success: false, status: 400, error: "Category title must be between 2 and 150 characters." };
    }

    await conn.query(
      `UPDATE help_categories SET title = ?, description = ?, icon = ?, sort_order = ?, status = ? WHERE id = ?`,
      [title, description, icon, sortOrder, status, categoryId]
    );

    await recordAudit(conn, {
      categoryId,
      actorId,
      action: existing.status !== status ? "category_status_changed" : "category_updated",
      fromStatus: existing.status,
      toStatus: status,
      note: `Updated category "${title}"`,
    });

    await conn.commit();

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.*, COUNT(g.id) AS guide_count
       FROM help_categories c
       LEFT JOIN help_guides g ON g.category_slug = c.slug
       WHERE c.id = ?
       GROUP BY c.id LIMIT 1`,
      [categoryId]
    );
    return { success: true, category: mapCategoryRow(rows[0]) };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteAdminCategory(
  categoryId: number,
  reassignToCategoryId: number | null,
  actorId: number
): Promise<{ success: true } | { success: false; status: number; error: string }> {
  await ensureHelpSeeded();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [catRows] = await conn.query<RowDataPacket[]>(
      "SELECT * FROM help_categories WHERE id = ? LIMIT 1 FOR UPDATE",
      [categoryId]
    );
    if (catRows.length === 0) {
      await conn.rollback();
      return { success: false, status: 404, error: "Help category not found." };
    }
    const targetCat = catRows[0];

    const [guideCountRows] = await conn.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM help_guides WHERE category_slug = ?",
      [targetCat.slug]
    );
    const guideCount = Number(guideCountRows[0]?.cnt || 0);

    if (guideCount > 0) {
      if (!reassignToCategoryId || reassignToCategoryId === categoryId) {
        await conn.rollback();
        return {
          success: false,
          status: 409,
          error: `Category contains ${guideCount} guide(s). Reassign them to another category before deleting.`,
        };
      }
      const [destRows] = await conn.query<RowDataPacket[]>(
        "SELECT id, slug FROM help_categories WHERE id = ? LIMIT 1",
        [reassignToCategoryId]
      );
      if (destRows.length === 0) {
        await conn.rollback();
        return { success: false, status: 400, error: "Target reassignment category not found." };
      }
      await conn.query("UPDATE help_guides SET category_slug = ? WHERE category_slug = ?", [
        destRows[0].slug,
        targetCat.slug,
      ]);
    }

    await conn.query("DELETE FROM help_categories WHERE id = ?", [categoryId]);
    await recordAudit(conn, {
      categoryId,
      actorId,
      action: "category_deleted",
      fromStatus: targetCat.status,
      toStatus: null,
      note: `Deleted category "${targetCat.title}"`,
    });
    await conn.commit();
    return { success: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function listHelpAuditLogs(guideId?: number, limit = 50): Promise<HelpAuditLog[]> {
  await ensureHelpSeeded();
  const params: number[] = [];
  const where = guideId ? "WHERE l.guide_id = ?" : "";
  if (guideId) params.push(guideId);
  params.push(Math.min(100, Math.max(1, limit)));

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT l.*, u.first_name, u.last_name, u.email
     FROM help_guide_audit_logs l
     LEFT JOIN users u ON l.actor_id = u.id
     ${where}
     ORDER BY l.id DESC
     LIMIT ?`,
    params
  );

  return rows.map((r) => ({
    id: Number(r.id),
    guideId: r.guide_id ? Number(r.guide_id) : null,
    categoryId: r.category_id ? Number(r.category_id) : null,
    actorId: Number(r.actor_id),
    actorName: r.first_name ? `${r.first_name} ${r.last_name || ""}`.trim() : undefined,
    actorEmail: r.email ? String(r.email) : undefined,
    action: String(r.action),
    fromStatus: r.from_status ? String(r.from_status) : null,
    toStatus: r.to_status ? String(r.to_status) : null,
    note: r.note ? String(r.note) : null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function recordHelpImageAudit(
  actorId: number,
  action: "image_uploaded" | "image_removed",
  note: string,
  guideId?: number | null
) {
  await ensureHelpSeeded();
  await recordAudit(pool, {
    guideId: guideId ?? null,
    actorId,
    action,
    note,
  });
}
