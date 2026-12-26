"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Eye, Loader2, XCircle } from "lucide-react";
import { fetchBackend } from "@/lib/api";

interface CourseSubmissionRow {
  id: number;
  courseId: number;
  versionNumber: number;
  title: string;
  category: string;
  level: string;
  language: string;
  duration: string;
  price: number;
  shortDescription: string;
  summary: string;
  learningObjectives: string[];
  updateType: string;
  changeSummary: string | null;
  moderationStatus: "draft" | "pending_review" | "approved" | "rejected" | "withdrawn";
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  courseSlug: string;
  courseStatus: string;
  instructorId: number;
  instructorEmail: string;
  instructorName: string;
  curriculumSnapshot?: Array<{
    phaseNumber: number;
    title: string;
    topics?: Array<{
      title: string;
      videos?: Array<{ title: string; url: string }>;
      resources?: Array<{ title: string; originalFilename: string; fileFormat: string }>;
    }>;
  }>;
}

interface AdminCourseModerationSectionProps {
  onDecisionCompleted: (message: string) => Promise<void> | void;
}

export default function AdminCourseModerationSection({
  onDecisionCompleted,
}: AdminCourseModerationSectionProps) {
  const [filter, setFilter] = useState<"pending_review" | "approved" | "rejected" | "withdrawn" | "all">(
    "pending_review"
  );
  const [submissions, setSubmissions] = useState<CourseSubmissionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CourseSubmissionRow | null>(null);
  const [actionMode, setActionMode] = useState<"none" | "confirm_approve" | "confirm_reject">("none");
  const [rejectReason, setRejectReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSubmissions = useCallback(
    async (statusFilter: typeof filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchBackend(`/academy/admin/course-submissions?status=${statusFilter}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(json.error || "Failed to load course submissions.");
          return;
        }
        setSubmissions(Array.isArray(json.submissions) ? json.submissions : []);
      } catch {
        setError("Network error while loading course submissions.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadSubmissions(filter);
  }, [filter, loadSubmissions]);

  const handleInspect = async (sub: CourseSubmissionRow) => {
    setSelected(sub);
    setActionMode("none");
    setRejectReason("");
    setError(null);
    // Fetch full course submission details including snapshot
    try {
      const res = await fetchBackend(`/academy/admin/courses/${sub.courseId}`);
      if (res.ok) {
        const data = await res.json();
        const match = Array.isArray(data.versions)
          ? data.versions.find((v: { id: number }) => v.id === sub.id)
          : null;
        if (match) {
          setSelected({
            ...sub,
            ...match,
            instructorName: data.course?.instructorName || sub.instructorName,
            instructorEmail: data.course?.instructorEmail || sub.instructorEmail,
          });
        }
      }
    } catch {}
  };

  const handleApprove = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetchBackend(`/academy/admin/course-versions/${selected.id}/approve`, {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to approve course version.");
        return;
      }
      setSelected(null);
      setActionMode("none");
      await loadSubmissions(filter);
      await onDecisionCompleted(`Course "${selected.title}" (v${selected.versionNumber}) approved and published.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selected || submitting) return;
    if (rejectReason.trim().length < 10) {
      setError("Please provide a clear rejection reason (at least 10 characters).");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetchBackend(`/academy/admin/course-versions/${selected.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to reject course version.");
        return;
      }
      setSelected(null);
      setActionMode("none");
      setRejectReason("");
      await loadSubmissions(filter);
      await onDecisionCompleted(`Course "${selected.title}" (v${selected.versionNumber}) rejected with feedback.`);
    } finally {
      setSubmitting(false);
    }
  };

  const phases = Array.isArray(selected?.curriculumSnapshot) ? selected!.curriculumSnapshot! : [];
  const totalTopics = phases.reduce((acc, p) => acc + (p.topics?.length || 0), 0);
  const totalVideos = phases.reduce(
    (acc, p) => acc + (p.topics || []).reduce((ta, t) => ta + (t.videos?.length || 0), 0),
    0
  );
  const totalResources = phases.reduce(
    (acc, p) => acc + (p.topics || []).reduce((ta, t) => ta + (t.resources?.length || 0), 0),
    0
  );

  return (
    <section className="space-y-3 rounded-2xl border border-[#263342] bg-[#17212D] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <BookOpen size={17} className="text-[#D4AF37]" />
          <span>Course Submissions &amp; Approval Queue</span>
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "pending_review", label: "Pending Review" },
              { id: "approved", label: "Approved" },
              { id: "rejected", label: "Rejected" },
              { id: "withdrawn", label: "Withdrawn" },
              { id: "all", label: "All" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setSelected(null);
                setActionMode("none");
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? "bg-[#D4AF37] text-[#0B0F17]"
                  : "border border-[#263342] bg-[#0B0F17] text-slate-300 hover:border-slate-500"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-[#D4AF37]" size={22} />
        </div>
      ) : submissions.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          No {filter === "all" ? "" : filter.replace("_", " ")} course submissions found.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#263342]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#263342] bg-[#0B0F17] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Course</th>
                <th className="px-3 py-2.5">Instructor</th>
                <th className="px-3 py-2.5">Version</th>
                <th className="px-3 py-2.5">Price</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Submitted</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263342] text-slate-200">
              {submissions.map((sub) => (
                <tr key={sub.id}>
                  <td className="px-3 py-2.5 font-semibold text-white">
                    {sub.title}
                    <div className="text-[11px] font-normal text-slate-400">{sub.category}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {sub.instructorName}
                    <div className="text-[11px] text-slate-400">{sub.instructorEmail}</div>
                  </td>
                  <td className="px-3 py-2.5">v{sub.versionNumber}</td>
                  <td className="px-3 py-2.5 text-[#D4AF37] font-semibold">
                    {Number(sub.price).toLocaleString()} ETB
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        sub.moderationStatus === "approved"
                          ? "bg-[#159B87]/20 text-[#38D4BC]"
                          : sub.moderationStatus === "rejected"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-[#D4AF37]/20 text-[#D4AF37]"
                      }`}
                    >
                      {sub.moderationStatus.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-400">
                    {sub.submittedAt ? new Date(sub.submittedAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => void handleInspect(sub)}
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

      {/* Selected Course Inspection Panel */}
      {selected && (
        <div className="rounded-xl border border-[#D4AF37]/40 bg-[#0B0F17] p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                {selected.title} (v{selected.versionNumber})
              </h3>
              <p className="text-xs text-slate-400">
                Instructor: {selected.instructorName} ({selected.instructorEmail}) ·{" "}
                {selected.category} · {selected.level} · {selected.duration} ·{" "}
                <span className="text-[#D4AF37] font-semibold">
                  {Number(selected.price).toLocaleString()} ETB
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setActionMode("none");
              }}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <p className="text-xs text-slate-200 whitespace-pre-wrap">{selected.summary}</p>

          {Array.isArray(selected.learningObjectives) && selected.learningObjectives.length > 0 && (
            <div className="text-xs">
              <p className="font-semibold text-slate-400">Learning Objectives</p>
              <ul className="mt-1 list-disc list-inside text-slate-200 space-y-0.5">
                {selected.learningObjectives.map((obj, idx) => (
                  <li key={idx}>{obj}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-3 rounded-lg border border-[#263342] bg-[#111923] px-3 py-2 text-[11px] text-slate-300">
            <span><strong>Phases:</strong> {phases.length}</span>
            <span><strong>Topics:</strong> {totalTopics}</span>
            <span><strong>YouTube Videos:</strong> {totalVideos}</span>
            <span><strong>Private Resources:</strong> {totalResources}</span>
          </div>

          {selected.rejectionReason && (
            <p className="text-xs text-rose-300">
              <strong>Rejection Reason:</strong> {selected.rejectionReason}
            </p>
          )}

          {selected.moderationStatus === "pending_review" && (
            <div className="space-y-3 border-t border-[#263342] pt-3">
              {actionMode === "none" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode("confirm_approve");
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#159B87] px-4 py-2 text-xs font-bold text-white hover:bg-[#17b099]"
                  >
                    <CheckCircle2 size={14} />
                    <span>Approve Course</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode("confirm_reject");
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                  >
                    <XCircle size={14} />
                    <span>Reject Course</span>
                  </button>
                </div>
              )}

              {actionMode === "confirm_approve" && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#159B87]/40 bg-[#159B87]/10 p-3">
                  <p className="text-xs text-slate-200 flex-1">
                    Confirm approval of <strong>{selected.title}</strong> (v{selected.versionNumber})?
                    This will publish it to the Academy catalogue.
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleApprove()}
                    className="rounded-lg bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {submitting ? "Approving..." : "Confirm Approve"}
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
                    htmlFor="course-reject-reason"
                    className="block text-xs font-semibold text-rose-200"
                  >
                    Rejection Reason * (required, min 10 characters)
                  </label>
                  <textarea
                    id="course-reject-reason"
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Explain what needs to be fixed before resubmission."
                    className="w-full rounded-lg border border-[#263342] bg-[#0B0F17] p-2.5 text-xs text-white focus:border-rose-400 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleReject()}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {submitting ? "Rejecting..." : "Confirm Reject"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionMode("none");
                        setError(null);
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
  );
}
