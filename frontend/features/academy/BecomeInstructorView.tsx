"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  ShieldAlert,
  UserPlus,
  XCircle,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";

interface InstructorApplicationItem {
  id: number;
  fullName: string;
  headline: string;
  biography: string;
  expertiseCategories: string[];
  portfolioUrl: string | null;
  ownershipDeclared: boolean;
  status: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

interface InstructorProfileInfo {
  status: "approved" | "suspended";
  suspensionReason?: string | null;
}

const OTHER_CATEGORY = "Other";

export default function BecomeInstructorView() {
  const [loading, setLoading] = useState(true);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [applications, setApplications] = useState<InstructorApplicationItem[]>([]);
  const [latest, setLatest] = useState<InstructorApplicationItem | null>(null);
  const [profile, setProfile] = useState<InstructorProfileInfo | null>(null);

  // Form state matching exact backend contract
  const [fullName, setFullName] = useState("");
  const [headline, setHeadline] = useState("");
  const [biography, setBiography] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [otherCategory, setOtherCategory] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [ownershipDeclared, setOwnershipDeclared] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) {
      setIsSignedIn(false);
      setLoading(false);
      return;
    }
    setIsSignedIn(true);

    try {
      const [catRes, histRes, latestRes, meRes] = await Promise.all([
        fetchBackend("/academy/categories"),
        fetchBackend("/academy/instructor-applications/me"),
        fetchBackend("/academy/instructor-applications/me/latest"),
        fetchBackend("/academy/instructor/me"),
      ]);

      if (catRes.ok) {
        const catData = await catRes.json();
        if (Array.isArray(catData.categories)) {
          setCategories(catData.categories);
        }
      }

      if (histRes.ok) {
        const histData = await histRes.json();
        if (Array.isArray(histData.applications)) {
          setApplications(histData.applications);
        }
      }

      if (latestRes.ok) {
        const latestData = await latestRes.json();
        setLatest(latestData.application ?? null);
        if (latestData.instructorProfile) {
          setProfile(latestData.instructorProfile);
        }
      }

      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData.instructorProfile) {
          setProfile(meData.instructorProfile);
        }
      }
    } catch {
      setError("Unable to load your instructor application status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Load application and instructor-profile data when this view mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccessMsg(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (headline.trim().length < 5) {
      setError("Please enter a short professional headline (at least 5 characters).");
      return;
    }
    if (biography.trim().length < 20) {
      setError("Please provide a brief biography (at least 20 characters).");
      return;
    }
    if (selectedCategories.length === 0) {
      setError("Please select at least one expertise category.");
      return;
    }
    const includesOther = selectedCategories.includes(OTHER_CATEGORY);
    if (includesOther && (otherCategory.trim().length < 2 || otherCategory.trim().length > 80)) {
      setError("Enter your custom expertise category (2–80 characters).");
      return;
    }
    const expertiseCategories = selectedCategories.filter((cat) => cat !== OTHER_CATEGORY);
    if (includesOther) expertiseCategories.push(otherCategory.trim());
    if (expertiseCategories.length > 5) {
      setError("You can select at most 5 expertise categories.");
      return;
    }
    if (!ownershipDeclared) {
      setError("You must accept the content ownership declaration before applying.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchBackend("/academy/instructor-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          headline: headline.trim(),
          biography: biography.trim(),
          expertiseCategories: selectedCategories.filter((cat) => cat !== OTHER_CATEGORY),
          otherExpertiseCategory: includesOther ? otherCategory.trim() : null,
          portfolioUrl: portfolioUrl.trim() || null,
          ownershipDeclared,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to submit instructor application.");
        return;
      }
      setSuccessMsg(
        data.isResubmission
          ? "Your revised instructor application has been resubmitted for admin review."
          : "Your instructor application has been submitted and is now pending admin review."
      );
      setFullName("");
      setHeadline("");
      setBiography("");
      setSelectedCategories([]);
      setOtherCategory("");
      setPortfolioUrl("");
      setOwnershipDeclared(false);
      await loadData();
    } catch {
      setError("Network error while submitting application. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const isApproved = profile?.status === "approved";
  const isSuspended = profile?.status === "suspended";
  const isPending = latest?.status === "pending";
  const isRejected = latest?.status === "rejected";
  const canSubmitForm = isSignedIn && !isApproved && !isSuspended && !isPending;

  return (
    <AcademyPageShell className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#263342] bg-[#0B0F17] px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
            <GraduationCap size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Become an Instructor</h1>
            <p className="text-xs text-slate-400">
              Apply to teach structured courses on Hulu Market Academy and track your review status.
            </p>
          </div>
        </div>
        <Link
          href="/educational-videos"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition"
        >
          <ArrowLeft size={14} />
          <span>Back to Academy</span>
        </Link>
      </header>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
        </div>
      ) : !isSignedIn ? (
        <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center space-y-3">
          <ShieldAlert size={28} className="mx-auto text-[#D4AF37]" />
          <h2 className="text-base font-bold text-white">Sign in required</h2>
          <p className="text-sm text-slate-300 max-w-md mx-auto">
            Please sign in with your Hulu Market account to submit an instructor application or
            check your review status.
          </p>
          <Link
            href="/signin"
            className="inline-flex rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
          >
            Sign In
          </Link>
        </section>
      ) : (
        <>
          {successMsg && (
            <div
              role="status"
              className="rounded-xl border border-[#159B87]/40 bg-[#159B87]/15 px-4 py-3 text-xs font-semibold text-[#38D4BC]"
            >
              {successMsg}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Current Status Card */}
          {isApproved && (
            <section className="rounded-2xl border border-[#159B87]/40 bg-[#159B87]/10 p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 size={24} className="text-[#38D4BC] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-white">Approved Instructor</h2>
                  <p className="text-xs text-slate-200 mt-1">
                    Your instructor account is approved and active. Manage course drafts and
                    approval updates from the Academy section in your main Dashboard.
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard?section=academy"
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
              >
                <GraduationCap size={15} />
                <span>Open Dashboard Academy</span>
              </Link>
            </section>
          )}

          {isSuspended && (
            <section className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 flex items-start gap-3">
              <ShieldAlert size={22} className="text-rose-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-white">Instructor Account Suspended</h2>
                <p className="text-xs text-rose-200 mt-1">
                  {profile?.suspensionReason ||
                    "Your instructor account is currently suspended. Please contact support."}
                </p>
              </div>
            </section>
          )}

          {!isApproved && !isSuspended && isPending && latest && (
            <section className="rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-6 space-y-2">
              <div className="flex items-center gap-2 text-[#D4AF37]">
                <Clock size={20} />
                <h2 className="text-base font-bold text-white">Application Pending Admin Review</h2>
              </div>
              <p className="text-xs text-slate-200">
                Submitted on {new Date(latest.createdAt).toLocaleString()} for{" "}
                <strong>{latest.expertiseCategories.join(", ")}</strong>. Course creation remains
                locked until an administrator approves your application.
              </p>
            </section>
          )}

          {!isApproved && !isSuspended && isRejected && latest && (
            <section className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 space-y-2">
              <div className="flex items-center gap-2 text-rose-400">
                <XCircle size={20} />
                <h2 className="text-base font-bold text-white">Latest Application Rejected</h2>
              </div>
              <p className="text-xs text-rose-200">
                <strong>Admin Rejection Reason:</strong>{" "}
                {latest.rejectionReason || "No reason provided."}
              </p>
              <p className="text-xs text-slate-300">
                You may address the feedback below and submit a new application. Your previous
                application history is preserved.
              </p>
            </section>
          )}

          {/* Application Form */}
          {canSubmitForm && (
            <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-6 space-y-5">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-[#D4AF37]" />
                <h2 className="text-base font-bold text-white">
                  {isRejected ? "Submit a New Instructor Application" : "Instructor Application Form"}
                </h2>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="inst-fullname" className="text-xs font-semibold text-slate-200">
                      Full Name *
                    </label>
                    <input
                      id="inst-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full legal or display name"
                      className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="inst-headline" className="text-xs font-semibold text-slate-200">
                      Professional Headline *
                    </label>
                    <input
                      id="inst-headline"
                      type="text"
                      required
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="e.g., Senior Full-Stack Developer"
                      className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="inst-bio" className="text-xs font-semibold text-slate-200">
                    Biography &amp; Teaching Experience *
                  </label>
                  <textarea
                    id="inst-bio"
                    required
                    rows={4}
                    value={biography}
                    onChange={(e) => setBiography(e.target.value)}
                    placeholder="Share your background, qualifications, and the courses you plan to teach."
                    className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Expertise Categories * (select one or more)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((cat) => {
                      const active = selectedCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          aria-pressed={active}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]"
                              : "border-[#263342] bg-[#0B0F17] text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  {selectedCategories.includes(OTHER_CATEGORY) && (
                    <div className="max-w-md space-y-1.5 pt-1">
                      <label
                        htmlFor="inst-other-category"
                        className="text-xs font-semibold text-slate-200"
                      >
                        Enter your expertise category *
                      </label>
                      <input
                        id="inst-other-category"
                        type="text"
                        required
                        maxLength={80}
                        value={otherCategory}
                        onChange={(e) => setOtherCategory(e.target.value)}
                        placeholder="e.g., Renewable Energy"
                        className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="inst-portfolio" className="text-xs font-semibold text-slate-200">
                    Portfolio / Reference URL (optional)
                  </label>
                  <input
                    id="inst-portfolio"
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#263342] bg-[#0B0F17] p-3.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ownershipDeclared}
                    onChange={(e) => setOwnershipDeclared(e.target.checked)}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <span>
                    I declare that any course content and learning materials I submit will be my
                    original work or properly authorized for publication on Hulu Market Academy.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] disabled:opacity-60 transition"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                  <span>{submitting ? "Submitting..." : "Submit Instructor Application"}</span>
                </button>
              </form>
            </section>
          )}

          {/* Application History */}
          {applications.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-white">Application History</h2>
              <div className="overflow-x-auto rounded-2xl border border-[#263342] bg-[#17212D]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#263342] bg-[#0B0F17] text-slate-400">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Categories</th>
                      <th className="px-4 py-3">Submitted</th>
                      <th className="px-4 py-3">Rejection Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263342] text-slate-200">
                    {applications.map((app) => (
                      <tr key={app.id}>
                        <td className="px-4 py-3 font-semibold">#{app.id}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                              app.status === "approved"
                                ? "bg-[#159B87]/20 text-[#38D4BC]"
                                : app.status === "rejected"
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-[#D4AF37]/20 text-[#D4AF37]"
                            }`}
                          >
                            {app.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">{app.expertiseCategories.join(", ")}</td>
                        <td className="px-4 py-3 text-slate-400">
                          {new Date(app.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-rose-300">
                          {app.rejectionReason || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </AcademyPageShell>
  );
}
