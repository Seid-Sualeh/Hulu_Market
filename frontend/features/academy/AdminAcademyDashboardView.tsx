"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";
import AdminCourseModerationSection from "./AdminCourseModerationSection";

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
}

interface AdminApplicationRow {
  id: number;
  userId: number;
  fullName: string;
  headline: string;
  biography: string;
  expertiseCategories: string[];
  portfolioUrl: string | null;
  ownershipDeclared: boolean;
  status: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  applicantEmail?: string;
  createdAt: string;
  reviewedAt: string | null;
}

interface AdminApplicationDetail {
  application: AdminApplicationRow;
  applicantHistory?: AdminApplicationRow[];
}

export default function AdminAcademyDashboardView() {
  const [data, setData] = useState<AdminAcademyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Instructor applications review state
  const [appFilter, setAppFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<AdminApplicationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionMode, setActionMode] = useState<"none" | "confirm_approve" | "confirm_reject">("none");
  const [rejectReason, setRejectReason] = useState("");
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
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
  }, []);

  const loadApplications = useCallback(async (filter: "pending" | "approved" | "rejected" | "all") => {
    setAppsLoading(true);
    try {
      const res = await fetchBackend(`/academy/admin/instructor-applications?status=${filter}`);
      if (res.ok) {
        const json = await res.json();
        setApplications(Array.isArray(json.applications) ? json.applications : []);
      }
    } finally {
      setAppsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (data) {
      void loadApplications(appFilter);
    }
  }, [data, appFilter, loadApplications]);

  const handleInspect = async (appId: number) => {
    setDetailLoading(true);
    setActionMode("none");
    setRejectReason("");
    setActionError(null);
    try {
      const res = await fetchBackend(`/academy/admin/instructor-applications/${appId}`);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.application) {
        setSelectedDetail({
          application: json.application,
          applicantHistory: Array.isArray(json.applicantHistory)
            ? json.applicantHistory
            : Array.isArray(json.history)
            ? json.history
            : [],
        });
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!selectedDetail || actionSubmitting) return;
    setActionSubmitting(true);
    setActionError(null);
    setStatusMsg(null);
    try {
      const res = await fetchBackend(
        `/academy/admin/instructor-applications/${selectedDetail.application.id}/approve`,
        { method: "POST" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Failed to approve application.");
        return;
      }
      setStatusMsg(`Application #${selectedDetail.application.id} approved.`);
      setActionMode("none");
      setSelectedDetail(null);
      await Promise.all([loadDashboard(), loadApplications(appFilter)]);
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!selectedDetail || actionSubmitting) return;
    if (rejectReason.trim().length < 10) {
      setActionError("Please provide a clear rejection reason (at least 10 characters).");
      return;
    }
    setActionSubmitting(true);
    setActionError(null);
    setStatusMsg(null);
    try {
      const res = await fetchBackend(
        `/academy/admin/instructor-applications/${selectedDetail.application.id}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: rejectReason.trim() }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json.error || "Failed to reject application.");
        return;
      }
      setStatusMsg(`Application #${selectedDetail.application.id} rejected.`);
      setActionMode("none");
      setRejectReason("");
      setSelectedDetail(null);
      await Promise.all([loadDashboard(), loadApplications(appFilter)]);
    } finally {
      setActionSubmitting(false);
    }
  };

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
              Instructor applications, moderation queue, authoritative entitlements, and outbox health.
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
          {statusMsg && (
            <div
              role="status"
              className="rounded-xl border border-[#159B87]/40 bg-[#159B87]/15 px-4 py-3 text-xs font-semibold text-[#38D4BC]"
            >
              {statusMsg}
            </div>
          )}

          {/* Overview Metrics */}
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

          {/* Instructor Applications Review */}
          <section className="space-y-3 rounded-2xl border border-[#263342] bg-[#17212D] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">Instructor Applications</h2>
              <div className="flex flex-wrap gap-1.5">
                {(["pending", "approved", "rejected", "all"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setAppFilter(tab);
                      setSelectedDetail(null);
                      setActionMode("none");
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                      appFilter === tab
                        ? "bg-[#D4AF37] text-[#0B0F17]"
                        : "border border-[#263342] bg-[#0B0F17] text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {appsLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="animate-spin text-[#D4AF37]" size={22} />
              </div>
            ) : applications.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No {appFilter === "all" ? "" : appFilter} instructor applications found.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#263342]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#263342] bg-[#0B0F17] text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Applicant</th>
                      <th className="px-3 py-2.5">Headline</th>
                      <th className="px-3 py-2.5">Categories</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Submitted</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263342] text-slate-200">
                    {applications.map((app) => (
                      <tr key={app.id}>
                        <td className="px-3 py-2.5 font-semibold text-white">
                          {app.fullName}
                          {app.applicantEmail && (
                            <div className="text-[11px] font-normal text-slate-400">
                              {app.applicantEmail}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">{app.headline}</td>
                        <td className="px-3 py-2.5">{app.expertiseCategories.join(", ")}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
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
                        <td className="px-3 py-2.5 text-slate-400">
                          {new Date(app.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleInspect(app.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#263342] bg-[#0B0F17] px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:border-[#D4AF37]"
                          >
                            <Eye size={12} />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Selected Application Details & Decision Panel */}
            {detailLoading && (
              <div className="flex justify-center py-4">
                <Loader2 className="animate-spin text-[#D4AF37]" size={20} />
              </div>
            )}

            {selectedDetail && (
              <div className="rounded-xl border border-[#D4AF37]/40 bg-[#0B0F17] p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Application #{selectedDetail.application.id}:{" "}
                      {selectedDetail.application.fullName}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {selectedDetail.application.headline}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDetail(null);
                      setActionMode("none");
                    }}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-400">Expertise Categories</p>
                    <p className="text-slate-200 mt-0.5">
                      {selectedDetail.application.expertiseCategories.join(", ")}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-400">Portfolio URL</p>
                    {selectedDetail.application.portfolioUrl ? (
                      <a
                        href={selectedDetail.application.portfolioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#38D4BC] hover:underline break-all"
                      >
                        {selectedDetail.application.portfolioUrl}
                      </a>
                    ) : (
                      <p className="text-slate-400">Not provided</p>
                    )}
                  </div>
                </div>

                <div className="text-xs">
                  <p className="font-semibold text-slate-400">Biography</p>
                  <p className="text-slate-200 mt-1 whitespace-pre-wrap">
                    {selectedDetail.application.biography}
                  </p>
                </div>

                {selectedDetail.application.rejectionReason && (
                  <p className="text-xs text-rose-300">
                    <strong>Rejection Reason:</strong> {selectedDetail.application.rejectionReason}
                  </p>
                )}

                {actionError && (
                  <p role="alert" className="text-xs font-semibold text-rose-400">
                    {actionError}
                  </p>
                )}

                {selectedDetail.application.status === "pending" && (
                  <div className="space-y-3 border-t border-[#263342] pt-3">
                    {actionMode === "none" && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode("confirm_approve");
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#159B87] px-4 py-2 text-xs font-bold text-white hover:bg-[#17b099]"
                        >
                          <CheckCircle2 size={14} />
                          <span>Approve Application</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode("confirm_reject");
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                        >
                          <XCircle size={14} />
                          <span>Reject Application</span>
                        </button>
                      </div>
                    )}

                    {actionMode === "confirm_approve" && (
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#159B87]/40 bg-[#159B87]/10 p-3">
                        <p className="text-xs text-slate-200 flex-1">
                          Confirm approval of <strong>{selectedDetail.application.fullName}</strong> as
                          an Academy Instructor?
                        </p>
                        <button
                          type="button"
                          disabled={actionSubmitting}
                          onClick={() => void handleConfirmApprove()}
                          className="rounded-lg bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                        >
                          {actionSubmitting ? "Approving..." : "Confirm Approve"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActionMode("none")}
                          className="rounded-lg border border-[#263342] px-3 py-1.5 text-xs text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {actionMode === "confirm_reject" && (
                      <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
                        <label
                          htmlFor="admin-reject-reason"
                          className="block text-xs font-semibold text-rose-200"
                        >
                          Rejection Reason * (required, min 10 characters)
                        </label>
                        <textarea
                          id="admin-reject-reason"
                          rows={3}
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Explain why the application is rejected so the applicant can address it."
                          className="w-full rounded-lg border border-[#263342] bg-[#0B0F17] p-2.5 text-xs text-white focus:border-rose-400 focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={actionSubmitting}
                            onClick={() => void handleConfirmReject()}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                          >
                            {actionSubmitting ? "Rejecting..." : "Confirm Reject"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionMode("none");
                              setActionError(null);
                            }}
                            className="rounded-lg border border-[#263342] px-3 py-1.5 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Course Submissions & Approval Queue */}
          <AdminCourseModerationSection
            onDecisionCompleted={async (message) => {
              setStatusMsg(message);
              await loadDashboard();
            }}
          />

          {/* Outbox Sync */}
          <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Entitlement Outbox Sync (Pending: {data.statistics.pendingOutboxEvents} · Failed:{" "}
                  {data.statistics.failedOutboxEvents})
                </h2>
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
