export const BRAND = {
  name: "Hulu Market",
  tagline: "Everything You Need. One Marketplace.",
  gold: "#D4AF37",
  darkBg: "#0B0F17",
} as const;

export function getWebsiteBaseUrl(raw?: string): string {
  const candidate = (raw || process.env.NEXT_PUBLIC_WEBSITE_URL || "https://hulu-market.vercel.app")
    .trim()
    .replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:") {
      return candidate;
    }
  } catch {
    // Fall back to verified production URL
  }
  return "https://hulu-market.vercel.app";
}

export function getWebsiteLogoUrl(websiteBaseUrl: string, raw?: string): string {
  const candidate = (raw || process.env.NEXT_PUBLIC_LOGO_URL || `${websiteBaseUrl}/logo.png`).trim();
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:") {
      return candidate;
    }
  } catch {
    // Fall back to verified production logo
  }
  return `${websiteBaseUrl}/logo.png`;
}

export function getVerifiedLinks(baseUrl = getWebsiteBaseUrl()) {
  const clean = baseUrl.replace(/\/+$/, "");
  return {
    home: clean,
    marketplace: `${clean}/marketplace`,
    help: `${clean}/help`,
  } as const;
}

export interface MarketplaceCategoryInfo {
  id: string;
  routeSlug: string;
  title: string;
  summary: string;
  highlights: string[];
  iconName: "users" | "book" | "monitor" | "car" | "home" | "graduation";
}

export const MARKETPLACE_CATEGORIES: MarketplaceCategoryInfo[] = [
  {
    id: "social-media",
    routeSlug: "social-media",
    title: "Social Media Accounts & Channels",
    summary:
      "Discover social channels and pages across platforms such as Telegram, YouTube, Facebook, Instagram, and TikTok.",
    highlights: [
      "Informational category overview only",
      "Platform-specific transfer guides in Help Center",
      "All account listings are browsed on the official website",
    ],
    iconName: "users",
  },
  {
    id: "digital-products",
    routeSlug: "digital-products",
    title: "Digital Products",
    summary:
      "Explore ebooks, study notes, templates, guides, and downloadable digital resources listed by creators.",
    highlights: [
      "Ebooks, templates, and digital guides",
      "Digital product details are viewed on the official website",
      "No in-app checkout inside Telegram",
    ],
    iconName: "book",
  },
  {
    id: "electronics",
    routeSlug: "electronics",
    title: "Electronics",
    summary:
      "Browse consumer electronics and tech items shared by marketplace sellers on Hulu Market.",
    highlights: [
      "Phones, laptops, accessories, and devices",
      "Listing details are reviewed on the main website",
    ],
    iconName: "monitor",
  },
  {
    id: "vehicles",
    routeSlug: "vehicles",
    title: "Vehicles",
    summary:
      "Discover vehicle listings and automotive offerings available on the Hulu Market platform.",
    highlights: [
      "Cars and transport listings",
      "Full listing information is hosted on hulu-market.vercel.app",
    ],
    iconName: "car",
  },
  {
    id: "houses-properties",
    routeSlug: "properties",
    title: "Houses & Properties",
    summary:
      "Explore residential and commercial property listings featured on Hulu Market.",
    highlights: [
      "Homes, apartments, and property listings",
      "Connect and review details on the official website",
    ],
    iconName: "home",
  },
  {
    id: "educational-resources",
    routeSlug: "education",
    title: "Educational Resources",
    summary:
      "Find educational videos, learning materials, and academic study resources.",
    highlights: [
      "Courses, study guides, and video lessons",
      "Available to explore on the main Hulu Market website",
    ],
    iconName: "graduation",
  },
];

export const HOW_IT_WORKS_STEPS = [
  {
    step: "1",
    title: "Discover Available Listings",
    description:
      "Explore marketplace categories here, then open the official Hulu Market website to browse active listings.",
  },
  {
    step: "2",
    title: "Review Listing Information",
    description:
      "Check listing descriptions, category details, and platform transfer guides carefully before taking action.",
  },
  {
    step: "3",
    title: "Use the Official Website",
    description:
      "All account sign-in, messaging, and applicable transaction workflows take place exclusively on hulu-market.vercel.app.",
  },
  {
    step: "4",
    title: "Follow Applicable Procedures",
    description:
      "Follow Hulu Market's documented buying, selling, and Help Center procedures for a structured experience.",
  },
] as const;

export function buildTelegramShareUrl(websiteUrl = getWebsiteBaseUrl()): string {
  const promoText =
    "Check out Hulu Market — an Ethiopia-focused online marketplace for discovering digital products, social media channels, and services!";
  return `https://t.me/share/url?url=${encodeURIComponent(websiteUrl)}&text=${encodeURIComponent(promoText)}`;
}
