"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  BookOpen,
  Bot,
  CarFront,
  ChevronRight,
  Compass,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  Home,
  ImageOff,
  LoaderCircle,
  Monitor,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
} from "lucide-react";
import BrandLogo from "./BrandLogo";
import {
  BRAND,
  HOW_IT_WORKS_STEPS,
  MARKETPLACE_CATEGORIES,
  buildTelegramShareUrl,
  getVerifiedLinks,
  type MarketplaceCategoryInfo,
} from "@/lib/constants";
import {
  buildWebsiteListingUrl,
  getListingFeedConfig,
  type PublicListing,
} from "@/lib/listings";
import {
  applyTelegramTheme,
  getTelegramWebApp,
  openExternalWebsite,
  openTelegramShare,
} from "@/lib/telegram";

function CategoryIcon({ name }: { name: MarketplaceCategoryInfo["iconName"] }) {
  const cls = "size-5 text-[#D4AF37]";
  switch (name) {
    case "users":
      return <Users className={cls} />;
    case "book":
      return <BookOpen className={cls} />;
    case "monitor":
      return <Monitor className={cls} />;
    case "car":
      return <CarFront className={cls} />;
    case "home":
      return <Home className={cls} />;
    case "graduation":
      return <GraduationCap className={cls} />;
  }
}

type ListingViewState =
  | { status: "idle" | "loading" | "unsupported" }
  | { status: "error"; message: string }
  | { status: "success"; listings: PublicListing[]; page: number; totalPages: number };

export default function MiniAppShell() {
  const links = getVerifiedLinks();
  const shareUrl = buildTelegramShareUrl(links.home);

  const [ready, setReady] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<MarketplaceCategoryInfo | null>(null);
  const [listingPage, setListingPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [listingState, setListingState] = useState<ListingViewState>({ status: "idle" });
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const updateTheme = () => applyTelegramTheme(tg);

    try {
      if (tg) {
        tg.ready();
        tg.expand();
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

  useEffect(() => {
    if (!selectedCategory) {
      setListingState({ status: "idle" });
      return;
    }
    if (!getListingFeedConfig(selectedCategory.id)) {
      setListingState({ status: "unsupported" });
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      category: selectedCategory.id,
      page: String(listingPage),
    });

    setListingState({ status: "loading" });
    fetch(`/api/listings?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok || !payload || typeof payload !== "object") {
          const errorMessage =
            payload && typeof payload === "object" && "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "Could not load marketplace listings. Please try again.";
          throw new Error(errorMessage);
        }

        const result = payload as {
          listings?: PublicListing[];
          page?: number;
          totalPages?: number;
        };
        if (!Array.isArray(result.listings)) {
          throw new Error("The marketplace returned an invalid listings response.");
        }
        setListingState({
          status: "success",
          listings: result.listings,
          page: result.page || listingPage,
          totalPages: result.totalPages || 1,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setListingState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load marketplace listings. Please try again.",
        });
      });

    return () => controller.abort();
  }, [selectedCategory, listingPage, retryCount]);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const backBtn = tg?.BackButton;
    if (!backBtn) return;

    const handleBack = () => {
      setSelectedCategory(null);
    };

    if (selectedCategory) {
      backBtn.show();
      backBtn.onClick(handleBack);
    } else {
      backBtn.hide();
    }

    return () => {
      backBtn.offClick(handleBack);
    };
  }, [selectedCategory]);

  const handleShare = () => {
    openTelegramShare(shareUrl);
    setShareFeedback("Share dialog opened for Telegram.");
    setTimeout(() => setShareFeedback(null), 3500);
  };

  const handleSelectCategory = (category: MarketplaceCategoryInfo) => {
    setListingPage(1);
    setSelectedCategory(category);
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
              <button
                key={category.id}
                type="button"
                onClick={() => handleSelectCategory(category)}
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
              </button>
            ))}
          </div>

          {selectedCategory && (
            <section
              aria-labelledby="listing-view-heading"
              className="rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  aria-label="Back to marketplace categories"
                  className="mt-0.5 rounded-lg border border-[var(--mini-border)] bg-[var(--mini-surface-raised)] p-2 text-[var(--mini-text)] hover:border-[#D4AF37]/60"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <CategoryIcon name={selectedCategory.iconName} />
                    <h3 id="listing-view-heading" className="text-base font-bold text-[var(--mini-heading)]">
                      {selectedCategory.title}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--mini-muted)]">
                    {selectedCategory.summary}
                  </p>
                </div>
              </div>

              {listingState.status === "loading" && (
                <div role="status" className="flex items-center gap-2 py-6 text-sm text-[var(--mini-muted)]">
                  <LoaderCircle className="size-4 animate-spin text-[#D4AF37]" />
                  Loading public listings…
                </div>
              )}

              {listingState.status === "unsupported" && (
                <div className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-bg)] p-4">
                  <h4 className="text-sm font-semibold text-[var(--mini-heading)]">
                    Public listings aren’t available for this category yet
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--mini-muted)]">
                    The verified public feed currently supports social media and digital product listings only.
                    We won’t show unverified or invented listings here.
                  </p>
                </div>
              )}

              {listingState.status === "error" && (
                <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-4">
                  <p className="text-sm text-[var(--mini-text)]">{listingState.message}</p>
                  <button
                    type="button"
                    onClick={() => setRetryCount((count) => count + 1)}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[var(--mini-border)] bg-[var(--mini-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--mini-text)]"
                  >
                    <RefreshCw className="size-3.5" />
                    Retry
                  </button>
                </div>
              )}

              {listingState.status === "success" && listingState.listings.length === 0 && (
                <div className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-bg)] p-4 text-sm text-[var(--mini-muted)]">
                  No active public listings were returned for this category.
                </div>
              )}

              {listingState.status === "success" && listingState.listings.length > 0 && (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {listingState.listings.map((listing) => {
                      const listingUrl = buildWebsiteListingUrl(
                        links.home,
                        selectedCategory.id,
                        listing.id
                      );
                      return (
                        <article
                          key={listing.id}
                          className="overflow-hidden rounded-xl border border-[var(--mini-border)] bg-[var(--mini-bg)]"
                        >
                          <div className="relative grid aspect-[16/9] place-items-center bg-[var(--mini-surface-raised)]">
                            <ImageOff className="size-7 text-[var(--mini-muted)]" aria-hidden="true" />
                            {listing.imageUrl && (
                              <img
                                src={listing.imageUrl}
                                alt={`${listing.title} listing`}
                                loading="lazy"
                                className="absolute inset-0 h-full w-full object-cover"
                                onError={(event) => {
                                  event.currentTarget.style.display = "none";
                                }}
                              />
                            )}
                          </div>
                          <div className="space-y-2.5 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-sm font-semibold leading-snug text-[var(--mini-heading)]">
                                {listing.title}
                              </h4>
                              <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                Active
                              </span>
                            </div>
                            {listing.category && (
                              <p className="text-[11px] text-[var(--mini-gold-text)]">{listing.category}</p>
                            )}
                            {listing.description && (
                              <p className="line-clamp-3 text-xs leading-relaxed text-[var(--mini-muted)]">
                                {listing.description}
                              </p>
                            )}
                            {listing.price !== null && (
                              <p className="text-xs font-semibold text-[var(--mini-text)]">
                                Price: {String(listing.price)}
                              </p>
                            )}
                            {listingUrl && (
                              <button
                                type="button"
                                onClick={() => openExternalWebsite(listingUrl)}
                                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
                              >
                                {selectedCategory.id === "social-media"
                                  ? "View / Buy on Website"
                                  : "View on Website"}
                                <ExternalLink className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {listingState.totalPages > 1 && (
                    <div className="flex items-center justify-between gap-3 border-t border-[var(--mini-border)] pt-3">
                      <button
                        type="button"
                        disabled={listingState.page <= 1}
                        onClick={() => setListingPage((page) => Math.max(1, page - 1))}
                        className="rounded-lg border border-[var(--mini-border)] px-3 py-2 text-xs font-medium text-[var(--mini-text)] disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="text-xs text-[var(--mini-muted)]">
                        Page {listingState.page} of {listingState.totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={listingState.page >= listingState.totalPages}
                        onClick={() =>
                          setListingPage((page) => Math.min(listingState.totalPages, page + 1))
                        }
                        className="rounded-lg border border-[var(--mini-border)] px-3 py-2 text-xs font-medium text-[var(--mini-text)] disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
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
