"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, FileText, HelpCircle, Loader2 } from "lucide-react";
import { fetchBackend } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import HelpBreadcrumbs from "@/features/help/HelpBreadcrumbs";
import HelpCategoryIcon from "@/features/help/HelpIcon";
import HelpSupportCta from "@/features/help/HelpSupportCta";
import type { HelpCategory, HelpGuideSummary } from "@/features/help/types";

export default function HelpCategoryPage() {
  const params = useParams();
  const slug = typeof params?.slug === "string" ? params.slug : "";
  const { user, mounted } = useAuth();
  const isAdmin = mounted && user?.role === "admin";

  const [category, setCategory] = useState<HelpCategory | null>(null);
  const [guides, setGuides] = useState<HelpGuideSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug || !mounted) return;
    let active = true;

    const loadCategory = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const endpoint = isAdmin
          ? `help/admin/categories/${encodeURIComponent(slug)}`
          : `help/categories/${encodeURIComponent(slug)}`;
        const res = await fetchBackend(endpoint);
        if (res.status === 400 || res.status === 404) {
          if (active) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (!res.ok || !data.success || !data.category) {
          if (active) setNotFound(true);
          return;
        }
        if (!active) return;
        setCategory(data.category);
        setGuides(Array.isArray(data.guides) ? data.guides : []);
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCategory();
    return () => {
      active = false;
    };
  }, [slug, mounted, isAdmin]);

  return (
    <div className="mx-auto max-w-5xl px-2 py-4 sm:px-4 lg:px-6 space-y-8">
      <HelpBreadcrumbs
        items={[
          { label: category ? category.title : "Category" },
        ]}
      />

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-400">
          <Loader2 className="size-7 animate-spin text-[#D4AF37]" aria-hidden="true" />
          <p className="text-xs font-medium">Loading category guides...</p>
        </div>
      ) : notFound || !category ? (
        <div className="rounded-3xl border border-white/[0.08] bg-[#101520] p-10 text-center space-y-4">
          <HelpCircle className="mx-auto size-10 text-slate-500" aria-hidden="true" />
          <h1 className="text-xl font-extrabold text-white">Help Category Not Found</h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            The help category you requested does not exist or is not currently published.
          </p>
          <Link
            href="/help"
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-slate-950 hover:brightness-110 transition"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to Help Center</span>
          </Link>
        </div>
      ) : (
        <>
          <header className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#151c29] to-[#0e131d] p-6 sm:p-8 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="grid size-14 shrink-0 place-items-center rounded-2xl border border-[#D4AF37]/30 bg-[#D4AF37]/10">
                <HelpCategoryIcon name={category.icon} className="size-7 text-[#D4AF37]" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{category.title}</h1>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{category.description}</p>
              </div>
            </div>
          </header>

          {guides.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#101520] p-8 text-center space-y-3">
              <FileText className="mx-auto size-8 text-slate-500" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">No published guides in this category yet</h2>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Guides for this category are currently being verified before publication. Check back soon or contact support below.
              </p>
              <Link
                href="/help"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Return to Help Center</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {guides.map((guide) => (
                <Link
                  key={guide.id}
                  href={`/help/guides/${guide.slug}`}
                  className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#101520] p-5 hover:border-[#D4AF37]/40 hover:bg-[#141b29] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {guide.platform && (
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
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
                      <span className="text-[11px] text-slate-500">Updated {guide.lastUpdated}</span>
                    </div>
                    <h2 className="text-base font-bold text-white group-hover:text-[#D4AF37] transition">
                      {guide.title}
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">{guide.shortDescription}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
                    <span>Read guide</span>
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      <HelpSupportCta />
    </div>
  );
}
