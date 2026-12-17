import { HELP_CATEGORIES, HELP_GUIDES } from "./help.data.js";
import {
  isSafeExternalUrl,
  isSafeHelpImageUrl,
  sanitizeHelpText,
  type HelpCategory,
  type HelpGuide,
  type HelpGuideSummary,
} from "./help.types.js";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidHelpSlug(slug: string): boolean {
  return typeof slug === "string" && slug.length > 0 && slug.length <= 120 && SLUG_REGEX.test(slug);
}

function sanitizeGuide(guide: HelpGuide, includeAdminFields = false): HelpGuide {
  const sanitized: HelpGuide = {
    ...guide,
    title: sanitizeHelpText(guide.title),
    shortDescription: sanitizeHelpText(guide.shortDescription),
    categoryName: sanitizeHelpText(guide.categoryName),
    platform: guide.platform ? sanitizeHelpText(guide.platform) : undefined,
    overview: sanitizeHelpText(guide.overview),
    beforeYouStart: guide.beforeYouStart.map(sanitizeHelpText),
    steps: guide.steps.map((s) => ({
      stepNumber: s.stepNumber,
      title: sanitizeHelpText(s.title),
      description: sanitizeHelpText(s.description),
      tip: s.tip ? sanitizeHelpText(s.tip) : undefined,
    })),
    secondaryStepsTitle: guide.secondaryStepsTitle
      ? sanitizeHelpText(guide.secondaryStepsTitle)
      : undefined,
    secondarySteps: guide.secondarySteps?.map((s) => ({
      stepNumber: s.stepNumber,
      title: sanitizeHelpText(s.title),
      description: sanitizeHelpText(s.description),
      tip: s.tip ? sanitizeHelpText(s.tip) : undefined,
    })),
    images: guide.images
      .filter((img) => isSafeHelpImageUrl(img.src))
      .map((img) => ({
        src: img.src.trim(),
        alt: sanitizeHelpText(img.alt),
        caption: sanitizeHelpText(img.caption),
      })),
    warnings: guide.warnings.map(sanitizeHelpText),
    buyerVerification: guide.buyerVerification?.map(sanitizeHelpText),
    sellerResponsibilities: guide.sellerResponsibilities?.map(sanitizeHelpText),
    troubleshooting: guide.troubleshooting.map((t) => ({
      problem: sanitizeHelpText(t.problem),
      solution: sanitizeHelpText(t.solution),
    })),
    faqs: guide.faqs?.map((f) => ({
      question: sanitizeHelpText(f.question),
      answer: sanitizeHelpText(f.answer),
    })),
    officialLinks: guide.officialLinks
      .filter((l) => isSafeExternalUrl(l.url))
      .map((l) => ({
        label: sanitizeHelpText(l.label),
        url: l.url.trim(),
      })),
    keywords: guide.keywords.map(sanitizeHelpText),
  };

  if (!includeAdminFields) {
    delete sanitized.needsAdminReview;
  } else if (guide.needsAdminReview) {
    sanitized.needsAdminReview = guide.needsAdminReview.map(sanitizeHelpText);
  }

  return sanitized;
}

function toSummary(guide: HelpGuide, includeStatus = false): HelpGuideSummary {
  const summary: HelpGuideSummary = {
    id: guide.id,
    title: sanitizeHelpText(guide.title),
    slug: guide.slug,
    shortDescription: sanitizeHelpText(guide.shortDescription),
    categorySlug: guide.categorySlug,
    categoryName: sanitizeHelpText(guide.categoryName),
    platform: guide.platform ? sanitizeHelpText(guide.platform) : undefined,
    lastUpdated: guide.lastUpdated,
    lastVerified: guide.lastVerified,
    popular: Boolean(guide.popular),
  };
  if (includeStatus) {
    summary.status = guide.status;
  }
  return summary;
}

function getPublishedGuidesRaw(): HelpGuide[] {
  const publishedCategorySlugs = new Set(
    HELP_CATEGORIES.filter((c) => c.status === "published").map((c) => c.slug)
  );
  return HELP_GUIDES.filter(
    (g) => g.status === "published" && publishedCategorySlugs.has(g.categorySlug)
  );
}

export function listPublishedCategories(
  includeDraftCounts = false
): Array<HelpCategory & { guideCount: number }> {
  const sourceGuides = includeDraftCounts ? HELP_GUIDES : getPublishedGuidesRaw();
  return HELP_CATEGORIES.filter((c) => c.status === "published")
    .sort((a, b) => a.order - b.order)
    .map((cat) => ({
      ...cat,
      title: sanitizeHelpText(cat.title),
      description: sanitizeHelpText(cat.description),
      guideCount: sourceGuides.filter((g) => g.categorySlug === cat.slug).length,
    }));
}

export function getPublishedCategoryWithGuides(
  slug: string,
  includeDraftsForAdmin = false
): { category: HelpCategory & { guideCount: number }; guides: HelpGuideSummary[] } | null {
  if (!isValidHelpSlug(slug)) return null;
  const cat = HELP_CATEGORIES.find((c) => c.slug === slug && c.status === "published");
  if (!cat) return null;

  const poolGuides = includeDraftsForAdmin ? HELP_GUIDES : getPublishedGuidesRaw();
  const guides = poolGuides
    .filter((g) => g.categorySlug === cat.slug)
    .map((g) => toSummary(g, includeDraftsForAdmin));

  return {
    category: {
      ...cat,
      title: sanitizeHelpText(cat.title),
      description: sanitizeHelpText(cat.description),
      guideCount: guides.length,
    },
    guides,
  };
}

export function getHelpOverview(includeDraftsForAdmin = false): {
  categories: Array<HelpCategory & { guideCount: number }>;
  popularGuides: HelpGuideSummary[];
  recentGuides: HelpGuideSummary[];
} {
  const categories = listPublishedCategories(includeDraftsForAdmin);
  const poolGuides = includeDraftsForAdmin ? HELP_GUIDES : getPublishedGuidesRaw();

  const popularGuides = poolGuides
    .filter((g) => g.popular)
    .slice(0, 6)
    .map((g) => toSummary(g, includeDraftsForAdmin));
  const recentGuides = [...poolGuides]
    .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated))
    .slice(0, 6)
    .map((g) => toSummary(g, includeDraftsForAdmin));

  return { categories, popularGuides, recentGuides };
}

export function getPublishedGuideBySlug(
  slug: string,
  includeDraftsForAdmin = false
): { guide: HelpGuide; relatedGuides: HelpGuideSummary[] } | null {
  if (!isValidHelpSlug(slug)) return null;
  const poolGuides = includeDraftsForAdmin ? HELP_GUIDES : getPublishedGuidesRaw();
  const found = poolGuides.find((g) => g.slug === slug);
  if (!found) return null;

  const relatedGuides = poolGuides
    .filter((g) => g.categorySlug === found.categorySlug && g.slug !== found.slug)
    .slice(0, 4)
    .map((g) => toSummary(g, includeDraftsForAdmin));

  return {
    guide: sanitizeGuide(found, includeDraftsForAdmin),
    relatedGuides,
  };
}

export function searchPublishedGuides(
  rawQuery: string,
  categorySlug?: string,
  includeDraftsForAdmin = false
): HelpGuideSummary[] {
  const cleanQuery = sanitizeHelpText(rawQuery).slice(0, 100).toLowerCase();
  let guides = includeDraftsForAdmin ? HELP_GUIDES : getPublishedGuidesRaw();

  if (categorySlug && isValidHelpSlug(categorySlug)) {
    guides = guides.filter((g) => g.categorySlug === categorySlug);
  }

  if (!cleanQuery) {
    return guides.map((g) => toSummary(g, includeDraftsForAdmin));
  }

  const terms = cleanQuery.split(/\s+/).filter(Boolean);
  return guides
    .filter((g) => {
      const haystack = [
        g.title,
        g.shortDescription,
        g.categoryName,
        g.platform || "",
        ...g.keywords,
      ]
        .join(" ")
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    })
    .map((g) => toSummary(g, includeDraftsForAdmin));
}
