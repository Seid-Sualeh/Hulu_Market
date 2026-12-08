"use client";

import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, X } from "lucide-react";

export type ConfirmModalVariant = "danger" | "warning" | "primary";

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmModalVariant;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const iconStyle =
    variant === "danger"
      ? "bg-rose-500/15 border-rose-500/30 text-rose-400"
      : variant === "warning"
      ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
      : "bg-teal-500/15 border-teal-500/30 text-teal-400";

  const confirmBtnStyle =
    variant === "danger"
      ? "bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20"
      : variant === "warning"
      ? "bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20"
      : "bg-teal-500 hover:bg-teal-400 text-slate-950 shadow-teal-500/20";

  const Icon =
    variant === "danger"
      ? ShieldAlert
      : variant === "warning"
      ? AlertTriangle
      : CheckCircle2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`grid size-11 shrink-0 place-items-center rounded-xl border ${iconStyle}`}>
              <Icon className="size-5" />
            </div>
            <div>
              <h3 id="confirm-modal-title" className="text-base font-bold text-white">
                {title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white transition disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-lg transition disabled:opacity-60 disabled:cursor-not-allowed ${confirmBtnStyle}`}
          >
            {loading && <Loader2 className="size-3.5 animate-spin" />}
            <span>{loading ? "Processing..." : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
