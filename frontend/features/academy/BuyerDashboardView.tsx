"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  PlayCircle,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";
import CourseArtwork from "./CourseArtwork";
import type { CourseArtworkVariant } from "./previewCourses";

interface BuyerCourseCard {
  id: number;
  courseId: number;
  escrowOrderId: number;
  status: "active" | "revoked_refund" | "suspended";
  hasAccess: boolean;
  slug: string;
  title: string;
  category: string;
  level: string;
  duration: string;
  artworkVariant: CourseArtworkVariant;
  instructorName: string;
  revocationReason: string | null;
  createdAt: string;
}

interface BuyerPurchaseRow {
  id: number;
  escrowOrderId: number;
  courseTitle: string;
  courseSlug: string;
  price: number;
  fundingState: string;
  escrowStatus: string;
  entitlementSyncState: string;
  instructorName?: string;
  createdAt: string;
}

interface BuyerDashboardData {
  summary: {
    activeCourses: number;
    revokedCourses: number;
    suspendedCourses: number;
    totalOrders: number;
    fundedOrders: number;
    refundedOrders: number;
  };
  courses: BuyerCourseCard[];
  purchaseHistory: BuyerPurchaseRow[];
}

export default function BuyerDashboardView() {
  const [data, setData] = useState<BuyerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) {
      setError("Please sign in to view your Academy learning dashboard.");
      setLoading(false);
      return;
    }

    fetchBackend("/academy/dashboard/buyer")
      .then(async (res) => {
        if (!active) return;
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(json.error || "Unable to load your Academy dashboard.");
          setLoading(false);
          return;
        }
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError("Network error while loading your Academy dashboard.");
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
            <h1 className="text-lg font-bold text-white">My Academy Learning</h1>
            <p className="text-xs text-slate-400">
              Your enrolled courses, entitlement access, and escrow purchase history.
            </p>
          </div>
        </div>
        <Link
          href="/educational-videos"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition"
        >
          <ArrowLeft size={14} />
          <span>Browse Courses</span>
        </Link>
      </header>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
        </div>
      ) : error || !data ? (
        <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center space-y-3">
          <ShieldAlert size={26} className="mx-auto text-[#D4AF37]" />
          <p className="text-sm text-slate-200">{error || "Dashboard unavailable."}</p>
          <Link
            href="/signin"
            className="inline-flex rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0F17]"
          >
            Sign In
          </Link>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Active Courses</p>
              <p className="mt-1 text-2xl font-bold text-[#159B87]">{data.summary.activeCourses}</p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Total Orders</p>
              <p className="mt-1 text-2xl font-bold text-white">{data.summary.totalOrders}</p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Funded Purchases</p>
              <p className="mt-1 text-2xl font-bold text-[#D4AF37]">{data.summary.fundedOrders}</p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Revoked (Refunded)</p>
              <p className="mt-1 text-2xl font-bold text-rose-400">{data.summary.revokedCourses}</p>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen size={17} className="text-[#D4AF37]" />
              <span>Purchased Courses</span>
            </h2>
            {data.courses.length === 0 ? (
              <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center text-sm text-slate-400">
                You have not enrolled in any Academy courses yet.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.courses.map((course) => (
                  <article
                    key={course.id}
                    className="overflow-hidden rounded-2xl border border-[#263342] bg-[#17212D] flex flex-col justify-between"
                  >
                    <div>
                      <CourseArtwork variant={course.artworkVariant} />
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#159B87]">
                            {course.category}
                          </span>
                          {course.hasAccess ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#159B87]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#38D4BC]">
                              <CheckCircle2 size={11} />
                              Active Access
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                              <XCircle size={11} />
                              {course.status === "revoked_refund" ? "Refunded" : "Suspended"}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-white">{course.title}</h3>
                        <p className="text-xs text-slate-400">
                          Instructor: {course.instructorName} · {course.level} · {course.duration}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Order #{course.escrowOrderId} ·{" "}
                          {new Date(course.createdAt).toLocaleDateString()}
                        </p>
                        {course.revocationReason && !course.hasAccess && (
                          <p className="text-xs text-rose-300">{course.revocationReason}</p>
                        )}
                      </div>
                    </div>
                    <div className="border-t border-[#263342] p-4">
                      {course.hasAccess ? (
                        <Link
                          href={`/educational-videos/${course.slug}`}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
                        >
                          <PlayCircle size={14} />
                          <span>Continue Learning</span>
                        </Link>
                      ) : (
                        <span className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#0B0F17] px-4 py-2 text-xs font-semibold text-slate-400">
                          Access Unavailable
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Clock size={17} className="text-[#159B87]" />
              <span>Course Purchase History</span>
            </h2>
            {data.purchaseHistory.length === 0 ? (
              <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-6 text-center text-sm text-slate-400">
                No purchase records found.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[#263342] bg-[#17212D]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#263342] bg-[#0B0F17] text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Course</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Funding</th>
                      <th className="px-4 py-3">Escrow Status</th>
                      <th className="px-4 py-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263342] text-slate-200">
                    {data.purchaseHistory.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3 font-semibold">#{row.escrowOrderId}</td>
                        <td className="px-4 py-3">{row.courseTitle}</td>
                        <td className="px-4 py-3 font-semibold text-[#D4AF37]">
                          {row.price.toLocaleString()} ETB
                        </td>
                        <td className="px-4 py-3">{row.fundingState}</td>
                        <td className="px-4 py-3">{row.escrowStatus}</td>
                        <td className="px-4 py-3 text-slate-400">
                          {new Date(row.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </AcademyPageShell>
  );
}
