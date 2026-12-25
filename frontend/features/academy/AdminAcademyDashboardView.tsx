"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";

interface AdminAcademyDashboardData {
  statistics: {
    totalInstructors: number;
    approvedInstructors: number;
    suspendedInstructors: number;
    pendingInstructorApplications: number;
    totalCourses: number;
    draftCourses: number;
    pendingReviewCourses: number;
    approvedCourses: number;
    rejectedCourses: number;
    withdrawnCourses: number;
    totalCourseOrders: number;
    confirmedFundedPurchases: number;
    activeEntitlements: number;
    revokedEntitlements: number;
    suspendedEntitlements: number;
    pendingOutboxEvents: number;
    failedOutboxEvents: number;
    openAccessInvestigations: number;
  };
  escrowSummary: {
    readOnly: boolean;
    totalActiveAndReleasedVolumeEtb: number;
    releasedVolumeEtb: number;
  };
  outboxEvents: Array<{
    id: number;
    eventKey: string;
    eventType: string;
    escrowOrderId: number;
    status: string;
    attempts: number;
    lastError: string | null;
  }>;
}

export default function AdminAcademyDashboardView() {
  const [data, setData] = useState<AdminAcademyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBackend("/academy/admin/dashboard");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Administrator access required.");
        setLoading(false);
        return;
      }
      setData(json);
      setLoading(false);
    } catch {
      setError("Network error while loading Academy admin dashboard.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleRetryOutbox = async () => {
    setRetrying(true);
    setStatusMsg(null);
    try {
      const res = await fetchBackend("/academy/admin/entitlements/retry-outbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 50 }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusMsg(
          `Outbox retry finished: ${json.processed ?? 0} processed, ${json.failed ?? 0} failed.`
        );
        await loadDashboard();
      }
    } finally {
      setRetrying(false);
    }
  };

  return (
    <AcademyPageShell className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#263342] bg-[#0B0F17] px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Academy Admin Operations</h1>
            <p className="text-xs text-slate-400">
              Instructors, moderation queue, authoritative entitlements, and outbox health.
            </p>
          </div>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition"
        >
          <ArrowLeft size={14} />
          <span>Main Admin</span>
        </Link>
      </header>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
        </div>
      ) : error || !data ? (
        <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center space-y-3">
          <ShieldAlert size={26} className="mx-auto text-[#D4AF37]" />
          <p className="text-sm text-slate-200">{error || "Admin dashboard unavailable."}</p>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Approved Instructors</p>
              <p className="mt-1 text-2xl font-bold text-[#159B87]">
                {data.statistics.approvedInstructors}
              </p>
              <p className="text-[11px] text-slate-500">
                Pending Apps: {data.statistics.pendingInstructorApplications}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Approved Courses</p>
              <p className="mt-1 text-2xl font-bold text-[#D4AF37]">
                {data.statistics.approvedCourses}
              </p>
              <p className="text-[11px] text-slate-500">
                Pending Review: {data.statistics.pendingReviewCourses}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Active Entitlements</p>
              <p className="mt-1 text-2xl font-bold text-white">
                {data.statistics.activeEntitlements}
              </p>
              <p className="text-[11px] text-slate-500">
                Revoked: {data.statistics.revokedEntitlements}
              </p>
            </div>
            <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
              <p className="text-xs text-slate-400">Escrow Volume (Read-Only)</p>
              <p className="mt-1 text-xl font-bold text-[#D4AF37]">
                {data.escrowSummary.totalActiveAndReleasedVolumeEtb.toLocaleString()} ETB
              </p>
              <p className="text-[11px] text-slate-500">
                Open Investigations: {data.statistics.openAccessInvestigations}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Entitlement Outbox Sync (Pending: {data.statistics.pendingOutboxEvents} · Failed:{" "}
                  {data.statistics.failedOutboxEvents})
                </h2>
                {statusMsg && <p className="text-xs text-[#38D4BC] mt-1">{statusMsg}</p>}
              </div>
              <button
                type="button"
                disabled={retrying}
                onClick={handleRetryOutbox}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0F17] disabled:opacity-60"
              >
                <RefreshCw size={13} className={retrying ? "animate-spin" : ""} />
                <span>Retry Pending/Failed</span>
              </button>
            </div>
          </section>
        </>
      )}
    </AcademyPageShell>
  );
}
