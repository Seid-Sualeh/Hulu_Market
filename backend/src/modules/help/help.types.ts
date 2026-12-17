export type HelpCategoryStatus = "published" | "inactive";

export type HelpGuideStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "unpublished"
  | "archived";

export type HelpStatus = HelpGuideStatus;

export interface HelpStep {
  stepNumber: number;
  title: string;
  description: string;
  tip?: string;
}

export interface HelpImage {
  src: string;
  alt: string;
  caption: string;
}

export interface HelpReferenceLink {
  label: string;
  url: string;
}

export interface HelpTroubleshootingItem {
  problem: string;
  solution: string;
}

export interface HelpFaqItem {
  question: string;
  answer: string;
}

export interface HelpCategory {
  id: string;
  dbId?: number;
  title: string;
  slug: string;
  description: string;
  icon: string;
  status: HelpCategoryStatus;
  order: number;
}

export interface HelpGuide {
  id: string;
  dbId?: number;
  title: string;
  slug: string;
  shortDescription: string;
  categorySlug: string;
  categoryName: string;
  platform?: string;
  overview: string;
  beforeYouStart: string[];
  steps: HelpStep[];
  secondaryStepsTitle?: string;
  secondarySteps?: HelpStep[];
  images: HelpImage[];
  warnings: string[];
  buyerVerification?: string[];
  sellerResponsibilities?: string[];
  troubleshooting: HelpTroubleshootingItem[];
  faqs?: HelpFaqItem[];
  officialLinks: HelpReferenceLink[];
  lastUpdated: string;
  lastVerified?: string;
  needsAdminReview?: string[];
  status: HelpGuideStatus;
  keywords: string[];
  popular?: boolean;
  createdBy?: number | null;
  updatedBy?: number | null;
  publishedBy?: number | null;
  publishedAt?: string | null;
}

export interface HelpGuideSummary {
  id: string;
  dbId?: number;
  title: string;
  slug: string;
  shortDescription: string;
  categorySlug: string;
  categoryName: string;
  platform?: string;
  lastUpdated: string;
  lastVerified?: string;
  status?: HelpGuideStatus;
  popular?: boolean;
}

export interface HelpAuditLog {
  id: number;
  guideId: number | null;
  categoryId: number | null;
  actorId: number;
  actorName?: string;
  actorEmail?: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: string;
}

/**
 * Strips HTML tags and control characters from text to prevent stored XSS.
 */
export function sanitizeHelpText(input: string): string {
  return String(input || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim();
}

/**
 * Validates that external reference links strictly use HTTPS and contain no dangerous schemes.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates that guide image URLs are either safe relative public paths or HTTPS URLs,
 * and never point to private upload or storage endpoints.
 */
export function isSafeHelpImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.toLowerCase().includes("private")) {
    return false;
  }
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  return isSafeExternalUrl(trimmed);
}
