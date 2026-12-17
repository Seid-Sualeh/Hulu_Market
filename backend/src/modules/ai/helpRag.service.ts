import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { ensureHelpSeeded } from "../help/help.service.js";
import {
  isSafeExternalUrl,
  sanitizeHelpText,
  type HelpFaqItem,
  type HelpReferenceLink,
  type HelpStep,
  type HelpTroubleshootingItem,
} from "../help/help.types.js";
import { AI_LIMITS } from "./ai.config.js";
import type { AiSuggestedGuide, HelpRagGuideContext } from "./ai.types.js";

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const AMHARIC_CONCEPT_HINTS: Array<{ pattern: RegExp; englishTerms: string[] }> = [
  { pattern: /ኤስክሮ|escrow|ዋስትና|ጥበቃ/i, englishTerms: ["escrow", "protection", "order", "complete"] },
  { pattern: /ገንዘብ|ክፍያ|ዲፖዚት|ባንክ|ቴሌብር|telebirr|cbe/i, englishTerms: ["payment", "deposit", "wallet", "withdraw"] },
  { pattern: /ቴሌግራም|telegram|ቻናል|ግሩፕ/i, englishTerms: ["telegram", "channel", "group", "transfer"] },
  { pattern: /ዩቲዩብ|youtube/i, englishTerms: ["youtube", "brand account", "transfer"] },
  { pattern: /ፌስቡክ|facebook/i, englishTerms: ["facebook", "page", "transfer"] },
  { pattern: /ኢንስታግራም|instagram/i, englishTerms: ["instagram", "handover", "transfer"] },
  { pattern: /ቲክቶክ|tiktok/i, englishTerms: ["tiktok", "transfer"] },
  { pattern: /ዲጂታል|ፋይል|ማውረድ|download/i, englishTerms: ["digital", "product", "download"] },
  { pattern: /ክርክር|ችግር|ሪፖርት|ድጋፍ|support|dispute/i, englishTerms: ["dispute", "support", "help"] },
  { pattern: /ፓስወርድ|ደህንነት|security|2fa/i, englishTerms: ["security", "account", "two-step"] },
];

function extractSearchTerms(query: string): string[] {
  const expanded: string[] = [];
  for (const hint of AMHARIC_CONCEPT_HINTS) {
    if (hint.pattern.test(query)) {
      expanded.push(...hint.englishTerms);
    }
  }

  const rawTokens = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  return Array.from(new Set([...rawTokens, ...expanded])).slice(0, 20);
}

export async function retrievePublishedHelpContext(query: string): Promise<{
  guides: HelpRagGuideContext[];
  suggestedGuides: AiSuggestedGuide[];
  contextText: string;
}> {
  await ensureHelpSeeded();

  // Strictly query ONLY published guides inside published categories.
  // Never select admin review notes, user IDs, or private tables.
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       g.slug,
       g.title,
       g.short_description,
       g.category_slug,
       c.title AS category_name,
       g.platform,
       g.overview,
       g.before_you_start_json,
       g.steps_json,
       g.warnings_json,
       g.buyer_verification_json,
       g.troubleshooting_json,
       g.faqs_json,
       g.official_links_json,
       g.keywords_json,
       g.popular
     FROM help_guides g
     JOIN help_categories c ON g.category_slug = c.slug
     WHERE g.status = 'published' AND c.status = 'published'
     ORDER BY g.popular DESC, g.updated_at DESC, g.id DESC`
  );

  const terms = extractSearchTerms(query);

  const scored = rows.map((row) => {
    const title = sanitizeHelpText(String(row.title || ""));
    const shortDescription = sanitizeHelpText(String(row.short_description || ""));
    const categoryName = sanitizeHelpText(String(row.category_name || row.category_slug || ""));
    const platform = row.platform ? sanitizeHelpText(String(row.platform)) : undefined;
    const overview = sanitizeHelpText(String(row.overview || ""));
    const keywords = safeParseJson<string[]>(row.keywords_json, []).map(sanitizeHelpText);
    const faqs = safeParseJson<HelpFaqItem[]>(row.faqs_json, []).map((f) => ({
      question: sanitizeHelpText(f.question),
      answer: sanitizeHelpText(f.answer),
    }));
    const steps = safeParseJson<HelpStep[]>(row.steps_json, []).map((s, idx) => ({
      stepNumber: Number(s.stepNumber) || idx + 1,
      title: sanitizeHelpText(s.title),
      description: sanitizeHelpText(s.description),
    }));
    const beforeYouStart = safeParseJson<string[]>(row.before_you_start_json, []).map(sanitizeHelpText);
    const warnings = safeParseJson<string[]>(row.warnings_json, []).map(sanitizeHelpText);
    const buyerVerification = safeParseJson<string[]>(row.buyer_verification_json, []).map(sanitizeHelpText);
    const troubleshooting = safeParseJson<HelpTroubleshootingItem[]>(row.troubleshooting_json, []).map((t) => ({
      problem: sanitizeHelpText(t.problem),
      solution: sanitizeHelpText(t.solution),
    }));
    const officialLinks = safeParseJson<HelpReferenceLink[]>(row.official_links_json, [])
      .filter((l) => l?.url && isSafeExternalUrl(l.url))
      .map((l) => ({
        label: sanitizeHelpText(l.label),
        url: l.url.trim(),
      }));

    const titleLower = title.toLowerCase();
    const platformLower = (platform || "").toLowerCase();
    const categoryLower = categoryName.toLowerCase();
    const keywordsLower = keywords.join(" ").toLowerCase();
    const bodyLower = [
      shortDescription,
      overview,
      ...faqs.map((f) => `${f.question} ${f.answer}`),
      ...steps.map((s) => `${s.title} ${s.description}`),
      ...troubleshooting.map((t) => `${t.problem} ${t.solution}`),
    ]
      .join(" ")
      .toLowerCase();

    let score = row.popular ? 1 : 0;
    for (const term of terms) {
      if (titleLower.includes(term)) score += 6;
      if (platformLower && platformLower.includes(term)) score += 7;
      if (keywordsLower.includes(term)) score += 5;
      if (categoryLower.includes(term)) score += 3;
      if (bodyLower.includes(term)) score += 2;
    }

    const guide: HelpRagGuideContext = {
      slug: String(row.slug),
      title,
      categoryName,
      categorySlug: String(row.category_slug),
      platform,
      shortDescription,
      overview,
      beforeYouStart,
      steps,
      warnings,
      buyerVerification,
      troubleshooting,
      faqs,
      officialLinks,
      url: `/help/guides/${String(row.slug)}`,
    };

    return { guide, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected = scored
    .filter((item, idx) => item.score > 1 || idx < 2)
    .slice(0, AI_LIMITS.MAX_RAG_GUIDES)
    .map((item) => item.guide);

  const suggestedGuides: AiSuggestedGuide[] = selected.map((g) => ({
    slug: g.slug,
    title: g.title,
    categoryName: g.categoryName,
    platform: g.platform,
    url: g.url,
  }));

  let contextText = selected
    .map((g) => {
      const lines: string[] = [
        `Guide: ${g.title} (${g.url})`,
        `Category: ${g.categoryName}${g.platform ? ` | Platform: ${g.platform}` : ""}`,
        `Summary: ${g.shortDescription}`,
      ];
      if (g.overview) {
        lines.push(`Overview: ${g.overview.slice(0, 320)}`);
      }
      if (g.beforeYouStart.length > 0) {
        lines.push(`Before You Start: ${g.beforeYouStart.slice(0, 3).join("; ")}`);
      }
      if (g.steps.length > 0) {
        lines.push(
          `Key Steps: ${g.steps
            .slice(0, 5)
            .map((s) => `${s.stepNumber}. ${s.title}: ${s.description.slice(0, 140)}`)
            .join(" | ")}`
        );
      }
      if (g.warnings.length > 0) {
        lines.push(`Warnings: ${g.warnings.slice(0, 3).join("; ")}`);
      }
      if (g.buyerVerification.length > 0) {
        lines.push(`Buyer Verification: ${g.buyerVerification.slice(0, 3).join("; ")}`);
      }
      if (g.faqs.length > 0) {
        lines.push(
          `FAQs: ${g.faqs
            .slice(0, 2)
            .map((f) => `Q: ${f.question} A: ${f.answer.slice(0, 160)}`)
            .join(" | ")}`
        );
      }
      if (g.officialLinks.length > 0) {
        lines.push(
          `Official Docs: ${g.officialLinks
            .slice(0, 2)
            .map((l) => `${l.label} (${l.url})`)
            .join(", ")}`
        );
      }
      return lines.join("\n");
    })
    .join("\n\n---\n\n");

  if (contextText.length > AI_LIMITS.MAX_RAG_CONTEXT_CHARS) {
    contextText = `${contextText.slice(0, AI_LIMITS.MAX_RAG_CONTEXT_CHARS)}\n[Context truncated for length]`;
  }

  return {
    guides: selected,
    suggestedGuides,
    contextText,
  };
}
