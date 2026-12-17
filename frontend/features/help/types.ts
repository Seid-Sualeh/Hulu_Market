export type HelpCategoryStatus = "published" | "inactive";

export type HelpGuideStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "unpublished"
  | "archived";

export type HelpStatus = HelpGuideStatus;

export interface HelpCategory {
  id: string;
  dbId?: number;
  title: string;
  slug: string;
  description: string;
  icon: string;
  status: HelpCategoryStatus;
  order: number;
  guideCount: number;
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

export interface HelpGuide extends HelpGuideSummary {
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
  needsAdminReview?: string[];
  keywords: string[];
  createdBy?: number | null;
  updatedBy?: number | null;
  publishedBy?: number | null;
  publishedAt?: string | null;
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
