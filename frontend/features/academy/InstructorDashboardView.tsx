"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, GraduationCap, Loader2, Pencil, ShieldAlert, Users } from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";

interface InstructorDashboardData {
  instructor: {
    userId: number;
    status: string;
    fullName: string;
    headline: string;
  };
  overview: {
    totalCourses: number;
    draftCourses: number;
    pendingReviewCourses: number;
    approvedCourses: number;
    rejectedCourses: number;
    withdrawnCourses: number;
  };
  moderationHistory: {
    totalSubmissions: number;
    approvedVersions: number;
    rejectedVersions: number;
    pendingVersions: number;
  };
  enrollmentSummary: {
    activeStudents: number;
    revokedEnrollments: number;
    totalFundedPurchases: number;
    refundedPurchases: number;
  };
  courses: Array<{
    id: number;
    title: string;
    slug: string;
    category: string;
    level: string;
    price: number;
    status: string;
    currentVersion: number;
    approvedVersionId: number | null;
    latestRejectionReason: string | null;
    activeStudents: number;
    fundedOrders: number;
    refundedOrders: number;
  }>;
}

export default function InstructorDashboardView({
  onEditCourse,
}: {
  onEditCourse?: (courseId: number) => void;
}) {
  const [data, setData] = useState<InstructorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) {
      // Reflect missing credentials from the browser's local storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Please sign in with an approved instructor account.");
      setLoading(false);
      return;
    }

    fetchBackend("/academy/dashboard/instructor")
      .then(async (res) => {
        if (!active) return;
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(json.error || "Instructor dashboard access denied.");
          setLoading(false);
          return;
        }
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError("Network error while loading instructor dashboard.");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AcademyPageShell className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#263342] bg-[#0B0F17] px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
            <GraduationCap size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Academy Instructor Dashboard</h1>
            <p className="text-xs text-slate-400">
              Course authoring overview, moderation statuses, and authoritative student counts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="#academy-course-authoring"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
          >
            <span>Create / Edit Course</span>
          </Link>
          <Link
            href="/educational-videos"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition"
          >
            <ArrowLeft size={14} />
            <span>Academy Catalogue</span>
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
        </div>
      ) : error || !data ? (
        <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center space-y-4">
          <ShieldAlert size={26} className="mx-auto text-[#D4AF37]" />
          <p className="text-sm text-slate-200">{error || "Instructor dashboard unavailable."}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/educational-videos/become-instructor"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
            >
              Apply / Check Application Status
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">{data.instructor.fullName}</p>
              <p className="text-xs text-slate-400">{data.instructor.headline}</p>
            </div>
            <span className="rounded-full bg-[#159B87]/20 px-3 py-1 text-xs font-bold uppercase text-[#38D4BC]">
              Status: {data.instructor.status}
            </span>
          </section>

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Active Students</p>
              <p className="mt-1 text-2xl font-bold text-[#159B87]">
                {data.enrollmentSummary.activeStudents}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Approved Courses</p>
              <p className="mt-1 text-2xl font-bold text-[#D4AF37]">
                {data.overview.approvedCourses}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Pending Review</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {data.overview.pendingReviewCourses}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Funded Purchases</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {data.enrollmentSummary.totalFundedPurchases}
              </p>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen size={17} className="text-[#D4AF37]" />
              <span>Your Courses ({data.overview.totalCourses})</span>
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-[#263342] bg-[#17212D]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#263342] bg-[#0B0F17] text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Active Students</th>
                    <th className="px-4 py-3">Notes &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263342] text-slate-200">
                  {data.courses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        No courses created yet.
                      </td>
                    </tr>
                  ) : (
                    data.courses.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-semibold text-white">{c.title}</td>
                        <td className="px-4 py-3">{c.status}</td>
                        <td className="px-4 py-3">v{c.currentVersion}</td>
                        <td className="px-4 py-3 text-[#D4AF37]">{c.price.toLocaleString()} ETB</td>
                        <td className="px-4 py-3 font-semibold text-[#38D4BC]">
                          <span className="inline-flex items-center gap-1">
                            <Users size={12} />
                            {c.activeStudents}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-rose-300">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>{c.latestRejectionReason || "—"}</span>
                            {onEditCourse && (
                              <button
                                type="button"
                                onClick={() => onEditCourse(c.id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#159B87]/40 bg-[#159B87]/10 px-2.5 py-1 text-[11px] font-semibold text-[#38D4BC] hover:bg-[#159B87]/20"
                              >
                                <Pencil size={11} />
                                Edit
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </AcademyPageShell>
  );
}
