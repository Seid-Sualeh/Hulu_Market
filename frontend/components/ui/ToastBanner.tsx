"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastState {
  id: number;
  type: ToastType;
  message: string;
}

export function useToast(autoHideMs = 4500) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: ToastType, message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), autoHideMs);
    return () => clearTimeout(timer);
  }, [toast, autoHideMs]);

  return { toast, showToast, clearToast };
}

export default function ToastBanner({
  toast,
  onClose,
}: {
  toast: ToastState | null;
  onClose: () => void;
}) {
  if (!toast) return null;

  const styles =
    toast.type === "success"
      ? "border-emerald-500/40 bg-[#0d1f1a] text-emerald-200"
      : toast.type === "error"
      ? "border-rose-500/40 bg-[#231016] text-rose-200"
      : "border-sky-500/40 bg-[#0f1a28] text-sky-200";

  const Icon =
    toast.type === "success"
      ? CheckCircle2
      : toast.type === "error"
      ? AlertCircle
      : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md ${styles}`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1 leading-relaxed">{toast.message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="rounded p-0.5 opacity-70 hover:opacity-100 transition"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
