"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  ChevronRight,
  Compass,
  ExternalLink,
  HelpCircle,
  Share2,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import BrandLogo from "./BrandLogo";
import CategoryIcon from "./CategoryIcon";
import {
  BRAND,
  HOW_IT_WORKS_STEPS,
  MARKETPLACE_CATEGORIES,
  buildTelegramShareUrl,
  getVerifiedLinks,
} from "@/lib/constants";
import {
  applyTelegramTheme,
  getTelegramWebApp,
  openExternalWebsite,
  openTelegramShare,
  supportsTelegramBackButton,
} from "@/lib/telegram";

export default function MiniAppShell() {
  const links = getVerifiedLinks();
  const shareUrl = buildTelegramShareUrl(links.home);

  const [ready, setReady] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const updateTheme = () => applyTelegramTheme(tg);

    try {
      if (tg) {
        tg.ready();
        tg.expand();
        if (supportsTelegramBackButton(tg)) tg.BackButton?.hide();
        updateTheme();
        tg.onEvent?.("themeChanged", updateTheme);
      } else {
        applyTelegramTheme(null);
      }
    } catch {
      applyTelegramTheme(null);
    }
    setReady(true);

    return () => {
      tg?.offEvent?.("themeChanged", updateTheme);
    };
  }, []);

  const handleShare = () => {
    openTelegramShare(shareUrl);
    setShareFeedback("Share dialog opened for Telegram.");
    setTimeout(() => setShareFeedback(null), 3500);
  };

  return (
    <div className="mini-app-shell min-h-screen bg-[var(--mini-bg)] text-[var(--mini-text)] flex flex-col">
      {/* A. Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--mini-border)] bg-[var(--mini-header-bg)] backdrop-blur">
        <div className="mx-auto max-w-3xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={38} />
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-wide text-[var(--mini-heading)] truncate">
                {BRAND.name}
              </p>
              <p className="text-[11px] text-[var(--mini-gold-text)] truncate">
                {BRAND.tagline}
              </p>
            </div>
          </div>

          <nav aria-label="Quick sections" className="flex items-center gap-1.5 text-xs">
            <a
              href="#categories"
              className="rounded-lg px-2.5 py-1.5 text-[var(--mini-link)] hover:bg-[var(--mini-surface-raised)] hover:text-[var(--mini-heading)] transition"
            >
              Categories
            </a>
            <a
              href="#how-it-works"
              className="hidden sm:inline-block rounded-lg px-2.5 py-1.5 text-[var(--mini-link)] hover:bg-[var(--mini-surface-raised)] hover:text-[var(--mini-heading)] transition"
            >
              How It Works
            </a>
            <a
              href="#support"
              className="rounded-lg px-2.5 py-1.5 text-[var(--mini-link)] hover:bg-[var(--mini-surface-raised)] hover:text-[var(--mini-heading)] transition"
            >
              Support
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 space-y-8">
        {!ready && (
          <div
            role="status"
            className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface)] px-4 py-2.5 text-xs text-[var(--mini-muted)]"
          >
            Loading Hulu Market Mini App…
          </div>
        )}

        {/* B. Hero Section */}
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-br from-[var(--mini-surface)] via-[var(--mini-surface-raised)] to-[var(--mini-bg)] p-5 sm:p-7 shadow-xl"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1 text-[11px] font-semibold text-[var(--mini-gold-text)] mb-3">
            <Compass className="size-3.5" />
            <span>Official Discovery Mini App</span>
          </div>

          <h1 id="hero-heading" className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--mini-heading)] leading-tight">
            Discover Digital Products, Social Channels &amp; Marketplace Listings
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-[var(--mini-muted)]">
            Hulu Market is an Ethiopia-focused online marketplace connecting buyers and sellers
            across digital products, social media channels, electronics, vehicles, properties, and
            educational resources.
          </p>

          <div className="mt-5 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => openExternalWebsite(links.home)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3 text-sm font-bold text-[#0B0F17] hover:bg-[#e3c04f] active:scale-[0.99] transition"
            >
              <span>Visit Hulu Market</span>
              <ExternalLink className="size-4" />
            </button>

            <a
              href="#categories"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface-raised)] px-5 py-3 text-sm font-semibold text-[var(--mini-text)] hover:border-[#D4AF37]/60 hover:text-[var(--mini-gold-text)] transition"
            >
              <span>Explore Categories</span>
              <ChevronRight className="size-4" />
            </a>
          </div>

          <p className="mt-3 text-[11px] text-[var(--mini-muted)]">
            Clicking &ldquo;Visit Hulu Market&rdquo; opens the main website at{" "}
            <span className="text-[var(--mini-text)] font-medium">hulu-market.vercel.app</span>.
          </p>
        </section>

        {/* C. Marketplace Categories */}
        <section id="categories" aria-labelledby="categories-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2 id="categories-heading" className="text-lg font-bold text-[var(--mini-heading)]">
                Marketplace Categories
              </h2>
              <p className="text-xs text-[var(--mini-muted)]">
                Explore active public listings from supported categories.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openExternalWebsite(links.marketplace)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--mini-link)] hover:underline shrink-0"
            >
              <span>Open Marketplace</span>
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MARKETPLACE_CATEGORIES.map((category) => (
              <Link
                key={category.id}
                href={`/categories/${category.routeSlug}`}
                className="group rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-4 text-left hover:border-[#D4AF37]/50 hover:bg-[var(--mini-surface-raised)] transition flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="size-10 shrink-0 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 grid place-items-center">
                    <CategoryIcon name={category.iconName} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--mini-heading)] group-hover:text-[var(--mini-gold-text)] transition">
                      {category.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--mini-muted)]">
                      {category.summary}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--mini-gold-text)]">
                  <ChevronRight className="size-3.5" />
                  <span>Explore listings</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* D. How Hulu Market Works */}
        <section id="how-it-works" aria-labelledby="how-heading" className="space-y-4">
          <div>
            <h2 id="how-heading" className="text-lg font-bold text-[var(--mini-heading)]">
              How Hulu Market Works
            </h2>
            <p className="text-xs text-[var(--mini-muted)]">
              Discover here, then complete all browsing and workflows on the official website.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-4 space-y-1.5"
              >
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-bold text-[var(--mini-gold-text)]">
                  {item.step}
                </span>
                <h3 className="text-sm font-semibold text-[var(--mini-heading)]">{item.title}</h3>
                <p className="text-xs leading-relaxed text-[var(--mini-muted)]">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* E. Trust and Safety */}
        <section
          aria-labelledby="trust-heading"
          className="rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-5 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-[#D4AF37]">
            <ShieldCheck className="size-5" />
            <h2 id="trust-heading" className="text-base font-bold text-[var(--mini-heading)]">
              Trust &amp; Safety
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[var(--mini-muted)]">
            Hulu Market provides a structured marketplace experience where eligible transactions and
            account procedures are handled through existing processes on our official website.
          </p>
          <p className="text-[11px] leading-relaxed text-[var(--mini-muted)]">
            This Telegram Mini App is for marketing and discovery only. It never requests
            passwords, login codes, OTPs, or payment details, and never processes payments inside
            Telegram.
          </p>
        </section>

        {/* F. Customer Support */}
        <section
          id="support"
          aria-labelledby="support-heading"
          className="rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <HelpCircle className="size-5 text-[#D4AF37]" />
            <h2 id="support-heading" className="text-base font-bold text-[var(--mini-heading)]">
              Customer Support &amp; Help Center
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[var(--mini-muted)]">
            Need help getting started, transferring a social media channel, or understanding how
            Hulu Market works? Visit our official Help Center on the website.
          </p>
          <div className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-bg)] p-3 flex items-start gap-2.5">
            <Bot className="size-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--mini-muted)] leading-relaxed">
              On the main Hulu Market website, you can also chat with{" "}
              <span className="font-semibold text-[var(--mini-heading)]">Hulu AI</span>, our automated informational
              support assistant grounded in published Help Center guides.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openExternalWebsite(links.help)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-semibold text-[var(--mini-gold-text)] hover:bg-[#D4AF37]/20 transition"
          >
            <span>Open Help Center on Website</span>
            <ExternalLink className="size-3.5" />
          </button>
        </section>

        {/* G. Share Hulu Market */}
        <section
          aria-labelledby="share-heading"
          className="rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-r from-[#121826] to-[#151e30] p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Share2 className="size-5 text-[#D4AF37]" />
            <h2 id="share-heading" className="text-base font-bold text-[var(--mini-heading)]">
              Share Hulu Market
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[var(--mini-muted)]">
            Invite friends and Telegram communities to discover Hulu Market on our official
            website.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
            >
              <Share2 className="size-3.5" />
              <span>Share on Telegram</span>
            </button>
            {shareFeedback && (
              <span role="status" className="text-xs text-[var(--mini-gold-text)]">
                {shareFeedback}
              </span>
            )}
          </div>
        </section>
      </main>

      {/* H. Footer */}
      <footer className="border-t border-[var(--mini-border)] bg-[var(--mini-header-bg)] py-6 px-4 mt-4">
        <div className="mx-auto max-w-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={28} />
            <div>
              <p className="text-xs font-bold text-[var(--mini-heading)]">{BRAND.name}</p>
              <p className="text-[11px] text-[var(--mini-muted)]">Official Marketing Mini App</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--mini-muted)]">
            <button
              type="button"
              onClick={() => openExternalWebsite(links.home)}
              className="hover:text-[var(--mini-gold-text)] transition inline-flex items-center gap-1"
            >
              <span>Website</span>
              <ExternalLink className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => openExternalWebsite(links.marketplace)}
              className="hover:text-[var(--mini-gold-text)] transition inline-flex items-center gap-1"
            >
              <span>Marketplace</span>
              <ExternalLink className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => openExternalWebsite(links.help)}
              className="hover:text-[var(--mini-gold-text)] transition inline-flex items-center gap-1"
            >
              <span>Help Center</span>
              <ExternalLink className="size-3" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
