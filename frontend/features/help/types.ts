export type HelpStatus = "published" | "draft";

export interface HelpCategory {
  id: string;
  title: string;
  slug: string;
  description: string;
  icon: string;
  status: HelpStatus;
  order: number;
  guideCount: number;
}

export interface HelpGuideSummary {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  categorySlug: string;
  categoryName: string;
  platform?: string;
  lastUpdated: string;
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

export interface HelpGuide extends HelpGuideSummary {
  overview: string;
  beforeYouStart: string[];
  steps: HelpStep[];
  images: HelpImage[];
  warnings: string[];
  buyerVerification?: string[];
  troubleshooting: HelpTroubleshootingItem[];
  officialLinks: HelpReferenceLink[];
  keywords: string[];
}
