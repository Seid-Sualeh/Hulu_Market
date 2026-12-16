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

function sanitizeGuideForPublic(guide: HelpGuide): HelpGuide {
  return {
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
    images: guide.images
      .filter((img) => isSafeHelpImageUrl(img.src))
      .map((img) => ({
        src: img.src.trim(),
        alt: sanitizeHelpText(img.alt),
        caption: sanitizeHelpText(img.caption),
      })),
    warnings: guide.warnings.map(sanitizeHelpText),
    buyerVerification: guide.buyerVerification?.map(sanitizeHelpText),
    troubleshooting: guide.troubleshooting.map((t) => ({
      problem: sanitizeHelpText(t.problem),
      solution: sanitizeHelpText(t.solution),
    })),
    officialLinks: guide.officialLinks
      .filter((l) => isSafeExternalUrl(l.url))
      .map((l) => ({
        label: sanitizeHelpText(l.label),
        url: l.url.trim(),
      })),
    keywords: guide.keywords.map(sanitizeHelpText),
  };
}

function toSummary(guide: HelpGuide): HelpGuideSummary {
  return {
    id: guide.id,
    title: sanitizeHelpText(guide.title),
    slug: guide.slug,
    shortDescription: sanitizeHelpText(guide.shortDescription),
    categorySlug: guide.categorySlug,
    categoryName: sanitizeHelpText(guide.categoryName),
    platform: guide.platform ? sanitizeHelpText(guide.platform) : undefined,
    lastUpdated: guide.lastUpdated,
    popular: Boolean(guide.popular),
  };
}

function getPublishedGuidesRaw(): HelpGuide[] {
  const publishedCategorySlugs = new Set(
    HELP_CATEGORIES.filter((c) => c.status === "published").map((c) => c.slug)
  );
  return HELP_GUIDES.filter(
    (g) => g.status === "published" && publishedCategorySlugs.has(g.categorySlug)
  );
}

export function listPublishedCategories(): Array<HelpCategory & { guideCount: number }> {
  const publishedGuides = getPublishedGuidesRaw();
  return HELP_CATEGORIES.filter((c) => c.status === "published")
    .sort((a, b) => a.order - b.order)
    .map((cat) => ({
      ...cat,
      title: sanitizeHelpText(cat.title),
      description: sanitizeHelpText(cat.description),
      guideCount: publishedGuides.filter((g) => g.categorySlug === cat.slug).length,
    }));
}

export function getPublishedCategoryWithGuides(
  slug: string
): { category: HelpCategory & { guideCount: number }; guides: HelpGuideSummary[] } | null {
  if (!isValidHelpSlug(slug)) return null;
  const cat = HELP_CATEGORIES.find((c) => c.slug === slug && c.status === "published");
  if (!cat) return null;

  const guides = getPublishedGuidesRaw()
    .filter((g) => g.categorySlug === cat.slug)
    .map(toSummary);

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

export function getHelpOverview(): {
  categories: Array<HelpCategory & { guideCount: number }>;
  popularGuides: HelpGuideSummary[];
  recentGuides: HelpGuideSummary[];
} {
  const categories = listPublishedCategories();
  const published = getPublishedGuidesRaw();

  const popularGuides = published.filter((g) => g.popular).slice(0, 6).map(toSummary);
  const recentGuides = [...published]
    .sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated))
    .slice(0, 6)
    .map(toSummary);

  return { categories, popularGuides, recentGuides };
}

export function getPublishedGuideBySlug(
  slug: string
): { guide: HelpGuide; relatedGuides: HelpGuideSummary[] } | null {
  if (!isValidHelpSlug(slug)) return null;
  const published = getPublishedGuidesRaw();
  const found = published.find((g) => g.slug === slug);
  if (!found) return null;

  const relatedGuides = published
    .filter((g) => g.categorySlug === found.categorySlug && g.slug !== found.slug)
    .slice(0, 4)
    .map(toSummary);

  return {
    guide: sanitizeGuideForPublic(found),
    relatedGuides,
  };
}

export function searchPublishedGuides(rawQuery: string, categorySlug?: string): HelpGuideSummary[] {
  const cleanQuery = sanitizeHelpText(rawQuery).slice(0, 100).toLowerCase();
  let guides = getPublishedGuidesRaw();

  if (categorySlug && isValidHelpSlug(categorySlug)) {
    guides = guides.filter((g) => g.categorySlug === categorySlug);
  }

  if (!cleanQuery) {
    return guides.map(toSummary);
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
    .map(toSummary);
}
