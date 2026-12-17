"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  ListChecks,
  Loader2,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import HelpBreadcrumbs from "@/features/help/HelpBreadcrumbs";
import HelpSupportCta from "@/features/help/HelpSupportCta";
import type { HelpGuide, HelpGuideSummary } from "@/features/help/types";

export default function HelpGuidePage() {
  const params = useParams();
  const slug = typeof params?.slug === "string" ? params.slug : "";
  const { user, mounted } = useAuth();
  const isAdmin = mounted && user?.role === "admin";

  const [guide, setGuide] = useState<HelpGuide | null>(null);
  const [relatedGuides, setRelatedGuides] = useState<HelpGuideSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug || !mounted) return;
    let active = true;

    const loadGuide = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const endpoint = isAdmin
          ? `help/admin/guides/${encodeURIComponent(slug)}`
          : `help/guides/${encodeURIComponent(slug)}`;
        const res = await fetchBackend(endpoint);
        if (res.status === 400 || res.status === 404) {
          if (active) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (!res.ok || !data.success || !data.guide) {
          if (active) setNotFound(true);
          return;
        }
        if (!active) return;
        setGuide(data.guide);
        setRelatedGuides(Array.isArray(data.relatedGuides) ? data.relatedGuides : []);
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadGuide();
    return () => {
      active = false;
    };
  }, [slug, mounted, isAdmin]);

  return (
    <div className="mx-auto max-w-4xl px-2 py-4 sm:px-4 lg:px-6 space-y-8">
      <HelpBreadcrumbs
        items={
          guide
            ? [
                { label: guide.categoryName, href: `/help/categories/${guide.categorySlug}` },
                { label: guide.title },
              ]
            : [{ label: "Guide" }]
        }
      />

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-400">
          <Loader2 className="size-7 animate-spin text-[#D4AF37]" aria-hidden="true" />
          <p className="text-xs font-medium">Loading guide...</p>
        </div>
      ) : notFound || !guide ? (
        <div className="rounded-3xl border border-white/[0.08] bg-[#101520] p-10 text-center space-y-4">
          <HelpCircle className="mx-auto size-10 text-slate-500" aria-hidden="true" />
          <h1 className="text-xl font-extrabold text-white">Guide Not Found</h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            This guide could not be found or is not yet published. Only verified, published guides are visible in the Help Center.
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
        <article className="space-y-8">
          {/* Header */}
          <header className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#151c29] to-[#0e131d] p-6 sm:p-8 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={`/help/categories/${guide.categorySlug}`}
                className="rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 transition"
              >
                {guide.categoryName}
              </Link>
              {guide.platform && (
                <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-slate-200">
                  {guide.platform}
                </span>
              )}
              {isAdmin && guide.status && (
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase ${
                    guide.status === "draft"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  }`}
                >
                  {guide.status}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 ml-auto">
                <Calendar className="size-3.5" aria-hidden="true" />
                <span>
                  Last updated: {guide.lastUpdated}
                  {guide.lastVerified ? ` • Verified: ${guide.lastVerified}` : ""}
                </span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {guide.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{guide.overview}</p>
          </header>

          {/* Admin-only Review Notes */}
          {isAdmin && guide.needsAdminReview && guide.needsAdminReview.length > 0 && (
            <section
              aria-label="Admin verification notes"
              className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-2"
            >
              <h2 className="text-sm font-bold text-amber-300">Admin Review Checklist (Hidden from Public)</h2>
              <ul className="list-disc pl-5 space-y-1 text-xs text-amber-100">
                {guide.needsAdminReview.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Before You Start */}
          {guide.beforeYouStart.length > 0 && (
            <section
              aria-labelledby="before-you-start-heading"
              className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-3"
            >
              <div className="flex items-center gap-2">
                <ListChecks className="size-5 text-[#D4AF37]" aria-hidden="true" />
                <h2 id="before-you-start-heading" className="text-lg font-bold text-white">
                  Before You Start
                </h2>
              </div>
              <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300">
                {guide.beforeYouStart.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-400" aria-hidden="true" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Numbered Instructions */}
          {guide.steps.length > 0 && (
            <section aria-labelledby="steps-heading" className="space-y-4">
              <h2 id="steps-heading" className="text-lg font-bold text-white">
                Step-by-Step Instructions
              </h2>
              <ol className="space-y-4">
                {guide.steps.map((step) => (
                  <li
                    key={step.stepNumber}
                    className="rounded-2xl border border-white/[0.08] bg-[#101520] p-5 flex items-start gap-4"
                  >
                    <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#D4AF37] text-xs font-extrabold text-slate-950">
                      {step.stepNumber}
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-bold text-white">{step.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{step.description}</p>
                      {step.tip && (
                        <p className="text-xs text-[#D4AF37] pt-1">Tip: {step.tip}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Secondary Steps (e.g., Group Ownership Transfer) */}
          {guide.secondarySteps && guide.secondarySteps.length > 0 && (
            <section aria-labelledby="secondary-steps-heading" className="space-y-4">
              <h2 id="secondary-steps-heading" className="text-lg font-bold text-white">
                {guide.secondaryStepsTitle || "Additional Procedure"}
              </h2>
              <ol className="space-y-4">
                {guide.secondarySteps.map((step) => (
                  <li
                    key={step.stepNumber}
                    className="rounded-2xl border border-white/[0.08] bg-[#101520] p-5 flex items-start gap-4"
                  >
                    <div className="grid size-8 shrink-0 place-items-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-xs font-extrabold text-[#D4AF37]">
                      {step.stepNumber}
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-bold text-white">{step.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{step.description}</p>
                      {step.tip && <p className="text-xs text-[#D4AF37] pt-1">Tip: {step.tip}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Optional Images & Captions */}
          {guide.images.length > 0 && (
            <section aria-label="Visual walkthrough" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {guide.images.map((img, i) => (
                <figure
                  key={i}
                  className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101520]"
                >
                  <img src={img.src} alt={img.alt} className="w-full h-auto object-cover" />
                  <figcaption className="px-4 py-2.5 text-xs text-slate-400">{img.caption}</figcaption>
                </figure>
              ))}
            </section>
          )}

          {/* Buyer Verification */}
          {guide.buyerVerification && guide.buyerVerification.length > 0 && (
            <section
              aria-labelledby="buyer-verify-heading"
              className="rounded-2xl border border-teal-500/25 bg-teal-500/5 p-6 space-y-3"
            >
              <h2 id="buyer-verify-heading" className="text-lg font-bold text-white">
                How the Buyer Verifies Delivery
              </h2>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                {guide.buyerVerification.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-400" aria-hidden="true" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Seller Responsibilities */}
          {guide.sellerResponsibilities && guide.sellerResponsibilities.length > 0 && (
            <section
              aria-labelledby="seller-resp-heading"
              className="rounded-2xl border border-[#D4AF37]/25 bg-[#D4AF37]/5 p-6 space-y-3"
            >
              <h2 id="seller-resp-heading" className="text-lg font-bold text-white">
                Seller Responsibilities
              </h2>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                {guide.sellerResponsibilities.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Important Warnings */}
          {guide.warnings.length > 0 && (
            <section
              aria-labelledby="warnings-heading"
              className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 space-y-3"
            >
              <div className="flex items-center gap-2 text-rose-300">
                <ShieldAlert className="size-5 shrink-0" aria-hidden="true" />
                <h2 id="warnings-heading" className="text-base sm:text-lg font-bold">
                  Important Security Warnings
                </h2>
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-rose-100">
                {guide.warnings.map((warn, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-400" aria-hidden="true" />
                    <span className="leading-relaxed">{warn}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Troubleshooting */}
          {guide.troubleshooting.length > 0 && (
            <section
              aria-labelledby="troubleshooting-heading"
              className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Wrench className="size-5 text-[#D4AF37]" aria-hidden="true" />
                <h2 id="troubleshooting-heading" className="text-lg font-bold text-white">
                  Troubleshooting
                </h2>
              </div>
              <div className="space-y-3">
                {guide.troubleshooting.map((item, i) => (
                  <div key={i} className="rounded-xl border border-white/[0.06] bg-[#0b0f17] p-4 space-y-1">
                    <h3 className="text-xs sm:text-sm font-bold text-white">{item.problem}</h3>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{item.solution}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Frequently Asked Questions */}
          {guide.faqs && guide.faqs.length > 0 && (
            <section
              aria-labelledby="faqs-heading"
              className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-4"
            >
              <h2 id="faqs-heading" className="text-lg font-bold text-white">
                Frequently Asked Questions
              </h2>
              <div className="space-y-3">
                {guide.faqs.map((faq, i) => (
                  <div key={i} className="rounded-xl border border-white/[0.06] bg-[#0b0f17] p-4 space-y-1">
                    <h3 className="text-xs sm:text-sm font-bold text-white">{faq.question}</h3>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Official External Links */}
          {guide.officialLinks.length > 0 && (
            <section
              aria-labelledby="official-links-heading"
              className="rounded-2xl border border-white/[0.08] bg-[#101520] p-6 space-y-3"
            >
              <h2 id="official-links-heading" className="text-base font-bold text-white">
                Official External References
              </h2>
              <ul className="space-y-2">
                {guide.officialLinks.map((link, i) => (
                  <li key={i}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#D4AF37] hover:underline"
                    >
                      <span>{link.label}</span>
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Related Guides */}
          {relatedGuides.length > 0 && (
            <section aria-labelledby="related-guides-heading" className="space-y-3">
              <h2 id="related-guides-heading" className="text-base font-bold text-white">
                More in {guide.categoryName}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {relatedGuides.map((rel) => (
                  <Link
                    key={rel.id}
                    href={`/help/guides/${rel.slug}`}
                    className="group rounded-2xl border border-white/[0.08] bg-[#101520] p-4 hover:border-[#D4AF37]/40 transition flex items-center justify-between gap-3"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-slate-200 group-hover:text-[#D4AF37] transition">
                      {rel.title}
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-slate-500 group-hover:text-[#D4AF37]" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </article>
      )}

      <HelpSupportCta />
    </div>
  );
}
