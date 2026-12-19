export const HULU_BRAND = {
  name: "Hulu Market",
  primaryGold: "#D4AF37",
  darkThemeBackground: "#0B0F17",
  tagline: "Everything You Need. One Marketplace.",
} as const;

export const BOT_MENU_LABELS = {
  VISIT_WEBSITE: "Visit Hulu Market",
  EXPLORE_MARKETPLACE: "Explore Marketplace",
  ABOUT_HULU_MARKET: "About Hulu Market",
  CUSTOMER_HELP: "Customer Help",
} as const;

export interface VerifiedWebsiteUrls {
  home: string;
  marketplace: string;
  help: string;
}

export function getVerifiedWebsiteUrls(baseUrl: string): VerifiedWebsiteUrls {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    home: cleanBase,
    marketplace: `${cleanBase}/marketplace`,
    help: `${cleanBase}/help`,
  };
}

export const BOT_SHORT_DESCRIPTION =
  "Official Hulu Market bot — Discover products, digital goods, and services at hulu-market.vercel.app.";

export const BOT_DESCRIPTION =
  "Hulu Market is an online marketplace for discovering digital products, social media channels, and services in one place. Use this official bot to explore Hulu Market and visit our website.";

export function buildWelcomeMessage(urls: VerifiedWebsiteUrls): string {
  return [
    `<b>✨ Welcome to ${HULU_BRAND.name}</b>`,
    `<i>${HULU_BRAND.tagline}</i>`,
    "",
    "Hulu Market is your online marketplace for discovering quality digital products, social media channels, and trusted services — all in one place.",
    "",
    "<b>What you can do on Hulu Market:</b>",
    "• Browse curated digital products and marketplace listings",
    "• Explore verified social media channels and services",
    "• Read step-by-step guides in our Customer Help Center",
    "",
    `🌐 <b>Official Website:</b> ${urls.home}`,
    "",
    "<i>Note: This bot is an informational marketing channel. All browsing, account actions, and transactions take place securely on the official Hulu Market website. Never share passwords, OTPs, or payment details here.</i>",
  ].join("\n");
}

export function buildAboutMessage(urls: VerifiedWebsiteUrls): string {
  return [
    `<b>🏆 About ${HULU_BRAND.name}</b>`,
    "",
    "Hulu Market is an Ethiopia-focused online marketplace built for discovering digital products, social media channels, and marketplace services with clear guidance and structured customer protection.",
    "",
    "<b>Highlights:</b>",
    "• Curated Marketplace categories",
    "• Dedicated Help Center for buyers and sellers",
    "• Official web platform with dark & gold (#D4AF37) experience",
    "",
    `🔗 Visit us online: ${urls.home}`,
  ].join("\n");
}

export function buildMarketplaceMessage(urls: VerifiedWebsiteUrls): string {
  return [
    "<b>🛒 Explore Hulu Market Marketplace</b>",
    "",
    "Discover active listings, digital products, and social media channels directly on our official Marketplace page.",
    "",
    `👉 ${urls.marketplace}`,
  ].join("\n");
}

export function buildHelpMessage(urls: VerifiedWebsiteUrls): string {
  return [
    "<b>📚 Hulu Market Customer Help</b>",
    "",
    "Visit the official Hulu Market Help Center for buying guides, selling instructions, account transfer steps, and customer support resources.",
    "",
    `👉 ${urls.help}`,
    "",
    "<i>Security reminder: Hulu Market will never ask for your password, login code, OTP, or payment credentials inside Telegram.</i>",
  ].join("\n");
}

export function buildSecurityRedirectMessage(urls: VerifiedWebsiteUrls): string {
  return [
    "<b>🔒 Security & Marketing Notice</b>",
    "",
    "This official Hulu Market bot does not process payments, deposits, or account logins, and never collects passwords, OTPs, or payment credentials.",
    "",
    `Please use the official website directly: ${urls.home}`,
  ].join("\n");
}

export function buildFallbackGuideMessage(urls: VerifiedWebsiteUrls): string {
  return [
    `<b>✨ ${HULU_BRAND.name}</b>`,
    "",
    "Use the menu buttons below to explore Hulu Market or visit our official website:",
    `🌐 ${urls.home}`,
  ].join("\n");
}
