"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ExternalLink,
  ImageOff,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import BrandLogo from "./BrandLogo";
import CategoryIcon from "./CategoryIcon";
import {
  BRAND,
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
  supportsTelegramBackButton,
} from "@/lib/telegram";

type ListingsState =
  | { status: "loading" | "unsupported" }
  | { status: "error"; message: string }
  | {
      status: "success";
      listings: PublicListing[];
      page: number;
      totalPages: number;
      total: number | null;
    };

interface CategoryListingsPageProps {
  category: MarketplaceCategoryInfo;
}

export default function CategoryListingsPage({
  category,
}: CategoryListingsPageProps) {
  const router = useRouter();
  const links = getVerifiedLinks();
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [listingsState, setListingsState] = useState<ListingsState>({
    status: "loading",
  });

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

    return () => {
      tg?.offEvent?.("themeChanged", updateTheme);
    };
  }, []);

  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg || !supportsTelegramBackButton(tg)) return;
    const backButton = tg.BackButton;
    if (!backButton) return;

    const handleBack = () => router.replace("/");
    backButton.show();
    backButton.onClick(handleBack);

    return () => {
      backButton.offClick(handleBack);
      backButton.hide();
    };
  }, [router]);

  useEffect(() => {
    const feed = getListingFeedConfig(category.id);
    if (!feed) {
      setListingsState({ status: "unsupported" });
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      category: category.id,
      page: String(page),
    });

    setListingsState({ status: "loading" });
    fetch(`/api/listings?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok || !payload || typeof payload !== "object") {
          const errorMessage =
            payload &&
            typeof payload === "object" &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "Could not load marketplace listings. Please try again.";
          throw new Error(errorMessage);
        }

        const result = payload as {
          listings?: PublicListing[];
          page?: number;
          totalPages?: number;
          total?: number | null;
        };
        if (!Array.isArray(result.listings)) {
          throw new Error("The marketplace returned an invalid listings response.");
        }

        setListingsState({
          status: "success",
          listings: result.listings,
          page: result.page || page,
          totalPages: result.totalPages || 1,
          total:
            typeof result.total === "number" &&
            Number.isSafeInteger(result.total) &&
            result.total >= 0
              ? result.total
              : null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setListingsState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load marketplace listings. Please try again.",
        });
      });

    return () => controller.abort();
  }, [category.id, page, retryCount]);

  return (
    <div className="mini-app-shell flex min-h-screen flex-col bg-[var(--mini-bg)] text-[var(--mini-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--mini-border)] bg-[var(--mini-header-bg)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogo size={38} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-wide text-[var(--mini-heading)]">
                {BRAND.name}
              </p>
              <p className="truncate text-[11px] text-[var(--mini-muted)]">
                {category.title}
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface)] px-3 py-2 text-xs font-semibold text-[var(--mini-text)] transition hover:border-[#D4AF37]/60"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:py-8">
        <section className="rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-br from-[var(--mini-surface)] via-[var(--mini-surface-raised)] to-[var(--mini-bg)] p-5 shadow-xl sm:p-7">
          <div className="flex items-start gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10">
              <CategoryIcon name={category.iconName} />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-extrabold leading-tight text-[var(--mini-heading)] sm:text-2xl">
                {category.title}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--mini-muted)]">
                {category.summary}
              </p>
            </div>
          </div>
          {listingsState.status === "success" &&
            listingsState.total !== null && (
              <p className="mt-4 text-xs font-medium text-[var(--mini-gold-text)]">
                {listingsState.total} active public{" "}
                {listingsState.total === 1 ? "listing" : "listings"}
              </p>
            )}
        </section>

        {listingsState.status === "loading" && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface)] px-4 py-10 text-sm text-[var(--mini-muted)]"
          >
            <LoaderCircle className="size-4 animate-spin text-[#D4AF37]" />
            Loading public listings…
          </div>
        )}

        {listingsState.status === "unsupported" && (
          <div className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-5">
            <h2 className="text-sm font-semibold text-[var(--mini-heading)]">
              Public listings aren’t available for this category yet
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--mini-muted)]">
              The verified public feed currently supports social media and digital
              product listings only. We won’t show unverified or invented listings
              here.
            </p>
          </div>
        )}

        {listingsState.status === "error" && (
          <div
            role="alert"
            className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-5"
          >
            <p className="text-sm text-[var(--mini-text)]">
              {listingsState.message}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--mini-border)] bg-[var(--mini-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--mini-text)]"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </button>
          </div>
        )}

        {listingsState.status === "success" &&
          listingsState.listings.length === 0 && (
            <div className="rounded-xl border border-[var(--mini-border)] bg-[var(--mini-surface)] p-5 text-sm text-[var(--mini-muted)]">
              No active public listings were returned for this category.
            </div>
          )}

        {listingsState.status === "success" &&
          listingsState.listings.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {listingsState.listings.map((listing) => {
                  const listingUrl = buildWebsiteListingUrl(
                    links.home,
                    category.id,
                    listing.id
                  );
                  return (
                    <article
                      key={listing.id}
                      className="overflow-hidden rounded-2xl border border-[var(--mini-border)] bg-[var(--mini-surface)]"
                    >
                      <div className="relative grid aspect-[16/9] place-items-center bg-[var(--mini-surface-raised)]">
                        <ImageOff
                          className="size-7 text-[var(--mini-muted)]"
                          aria-hidden="true"
                        />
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
                      <div className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-base font-semibold leading-snug text-[var(--mini-heading)]">
                            {listing.title}
                          </h2>
                          <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-300">
                            Active
                          </span>
                        </div>
                        {listing.category && (
                          <p className="text-xs text-[var(--mini-gold-text)]">
                            {listing.category}
                          </p>
                        )}
                        {listing.description && (
                          <p className="line-clamp-4 text-sm leading-relaxed text-[var(--mini-muted)]">
                            {listing.description}
                          </p>
                        )}
                        {listing.price !== null && (
                          <p className="text-sm font-semibold text-[var(--mini-text)]">
                            Price: {String(listing.price)}
                          </p>
                        )}
                        {listingUrl && (
                          <button
                            type="button"
                            onClick={() => openExternalWebsite(listingUrl)}
                            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-3 text-sm font-bold text-[#0B0F17] transition hover:bg-[#e3c04f]"
                          >
                            {category.id === "social-media"
                              ? "Buy on Website"
                              : "View on Website"}
                            <ExternalLink className="size-4" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {listingsState.totalPages > 1 && (
                <nav
                  aria-label="Listing pages"
                  className="flex items-center justify-between gap-3 border-t border-[var(--mini-border)] pt-4"
                >
                  <button
                    type="button"
                    disabled={listingsState.page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    className="min-h-10 rounded-lg border border-[var(--mini-border)] px-4 py-2 text-xs font-medium text-[var(--mini-text)] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-xs text-[var(--mini-muted)]">
                    Page {listingsState.page} of {listingsState.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={listingsState.page >= listingsState.totalPages}
                    onClick={() =>
                      setPage((current) =>
                        Math.min(listingsState.totalPages, current + 1)
                      )
                    }
                    className="min-h-10 rounded-lg border border-[var(--mini-border)] px-4 py-2 text-xs font-medium text-[var(--mini-text)] disabled:opacity-40"
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
      </main>
      <footer className="border-t border-[var(--mini-border)] px-4 py-4">
        <p className="mx-auto max-w-6xl text-center text-xs text-[var(--mini-muted)]">
          Listings open on the official Hulu Market website.
        </p>
      </footer>
    </div>
  );
}
