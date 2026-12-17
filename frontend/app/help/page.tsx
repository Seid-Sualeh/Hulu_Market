"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import HelpCategoryIcon from "@/features/help/HelpIcon";
import HelpSearchBar from "@/features/help/HelpSearchBar";
import HelpSupportCta from "@/features/help/HelpSupportCta";
import type { HelpCategory, HelpGuideSummary } from "@/features/help/types";

export default function HelpCenterPage() {
  const { user, mounted } = useAuth();
  const isAdmin = mounted && user?.role === "admin";
  const [categories, setCategories] = useState<HelpCategory[]>([]);
  const [popularGuides, setPopularGuides] = useState<HelpGuideSummary[]>([]);
  const [recentGuides, setRecentGuides] = useState<HelpGuideSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchResults, setSearchResults] = useState<HelpGuideSummary[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    let active = true;
    const loadOverview = async () => {
      setLoading(true);
      setError(null);
      try {
        const endpoint = isAdmin ? "help/admin/overview" : "help/overview";
        const res = await fetchBackend(endpoint);
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Unable to load Help Center content.");
        }
        if (!active) return;
        setCategories(Array.isArray(data.categories) ? data.categories : []);
        setPopularGuides(Array.isArray(data.popularGuides) ? data.popularGuides : []);
        setRecentGuides(Array.isArray(data.recentGuides) ? data.recentGuides : []);
      } catch (err: unknown) {
        if (!active) return;
        setError((err as Error).message || "Failed to load Help Center.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOverview();
    return () => {
      active = false;
    };
  }, [mounted, isAdmin]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!debouncedQuery) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    const runSearch = async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: debouncedQuery });
        const endpoint = isAdmin ? `help/admin/guides?${params.toString()}` : `help/guides?${params.toString()}`;
        const res = await fetchBackend(endpoint);
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.success && Array.isArray(data.guides)) {
          setSearchResults(data.guides);
        } else {
          setSearchResults([]);
        }
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    };
    runSearch();
    return () => {
      active = false;
    };
  }, [debouncedQuery, isAdmin]);

  const isSearching = debouncedQuery.length > 0;

  return (
    <div className="mx-auto max-w-7xl px-2 py-4 sm:px-4 lg:px-6 space-y-10">
      {/* Hero & Search */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#151c29] via-[#0f141e] to-[#0a0d14] p-6 sm:p-10 shadow-2xl">
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[#D4AF37]/10 blur-[120px]" />
        <div className="pointer-events-none absolute -left-24 -bottom-24 size-80 rounded-full bg-teal-500/10 blur-[120px]" />

        <div className="relative z-10 flex flex-col items-center text-center space-y-5 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3.5 py-1 text-xs font-semibold text-[#D4AF37]">
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Hulu Market Customer Help Center</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
            How can we help you?
          </h1>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-2xl">
            Find step-by-step guides on escrow protection, buying and selling channels, wallet deposits, digital product downloads, and account security.
          </p>

          <HelpSearchBar value={searchQuery} onChange={setSearchQuery} />
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-4 text-xs sm:text-sm text-rose-200"
        >
          <div className="flex items-center gap-3">
            <AlertCircle className="size-5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="shrink-0 rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400">
          <Loader2 className="size-7 animate-spin text-[#D4AF37]" aria-hidden="true" />
          <p className="text-xs font-medium">Loading Help Center guides...</p>
        </div>
      )}

      {/* Search Results View */}
      {!loading && isSearching && (
        <section aria-labelledby="help-search-results-heading" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="help-search-results-heading" className="text-lg font-bold text-white">
              Search results for &ldquo;{debouncedQuery}&rdquo;{" "}
              <span className="text-xs font-medium text-slate-400">({searchResults.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white transition"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Clear search</span>
            </button>
          </div>

          {searching ? (
            <div className="flex items-center gap-2.5 py-10 text-xs text-slate-400">
              <Loader2 className="size-4 animate-spin text-[#D4AF37]" aria-hidden="true" />
              <span>Searching published guides...</span>
            </div>
          ) : searchResults.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#101520] p-8 text-center space-y-3">
              <HelpCircle className="mx-auto size-8 text-slate-500" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">No matching guides found</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Try searching with broader keywords like &ldquo;escrow&rdquo;, &ldquo;deposit&rdquo;, &ldquo;digital&rdquo;, or &ldquo;dispute&rdquo;, or browse the categories below.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 transition"
              >
                Browse All Categories
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchResults.map((guide) => (
                <Link
                  key={guide.id}
                  href={`/help/guides/${guide.slug}`}
                  className="group rounded-2xl border border-white/[0.08] bg-[#101520] p-5 hover:border-[#D4AF37]/40 hover:bg-[#141b29] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#D4AF37]">
                        {guide.categoryName}
                      </span>
                      {guide.platform && (
                        <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          {guide.platform}
                        </span>
                      )}
                      {isAdmin && guide.status && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            guide.status === "draft"
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          }`}
                        >
                          {guide.status}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white group-hover:text-[#D4AF37] transition">
                      {guide.title}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                      {guide.shortDescription}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-slate-500">
                    <span>Updated {guide.lastUpdated}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#D4AF37]">
                      <span>Read guide</span>
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Categories Grid */}
      {!loading && categories.length > 0 && (
        <section aria-labelledby="help-categories-heading" className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="help-categories-heading" className="text-xl font-extrabold text-white">
                Browse by Category
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                Choose a topic to explore guides and platform policies.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/help/categories/${category.slug}`}
                className="group rounded-2xl border border-white/[0.08] bg-[#101520] p-5 hover:border-[#D4AF37]/40 hover:bg-[#141b29] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition flex flex-col justify-between gap-4 shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="grid size-11 place-items-center rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/10">
                      <HelpCategoryIcon name={category.icon} />
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                      {category.guideCount} {category.guideCount === 1 ? "guide" : "guides"}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white group-hover:text-[#D4AF37] transition">
                      {category.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                      {category.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37]">
                  <span>View category</span>
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Popular & Recently Updated Guides */}
      {!loading && !isSearching && (popularGuides.length > 0 || recentGuides.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Popular Guides */}
          <section
            aria-labelledby="popular-guides-heading"
            className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <TrendingUp className="size-5 text-[#D4AF37]" aria-hidden="true" />
              <h2 id="popular-guides-heading" className="text-lg font-bold text-white">
                Popular Guides
              </h2>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {popularGuides.map((guide) => (
                <Link
                  key={guide.id}
                  href={`/help/guides/${guide.slug}`}
                  className="group flex items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-lg"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-100 group-hover:text-[#D4AF37] transition">
                      {guide.title}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1">{guide.shortDescription}</p>
                  </div>
                  <ArrowRight
                    className="mt-1 size-4 shrink-0 text-slate-500 group-hover:text-[#D4AF37] transition"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>

          {/* Recently Updated Guides */}
          <section
            aria-labelledby="recent-guides-heading"
            className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <Clock className="size-5 text-teal-400" aria-hidden="true" />
              <h2 id="recent-guides-heading" className="text-lg font-bold text-white">
                Recently Updated Guides
              </h2>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {recentGuides.map((guide) => (
                <Link
                  key={guide.id}
                  href={`/help/guides/${guide.slug}`}
                  className="group flex items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-lg"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-100 group-hover:text-[#D4AF37] transition">
                      {guide.title}
                    </h3>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <FileText className="size-3 text-slate-500" aria-hidden="true" />
                      <span>{guide.categoryName}</span>
                      <span>•</span>
                      <span>Updated {guide.lastUpdated}</span>
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 size-4 shrink-0 text-slate-500 group-hover:text-[#D4AF37] transition"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}

      <HelpSupportCta />
    </div>
  );
}
