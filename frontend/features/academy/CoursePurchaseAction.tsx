"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, ShoppingBag } from "lucide-react";
import { fetchBackend } from "@/lib/api";

interface CoursePurchaseActionProps {
  courseId?: number;
  price?: number;
  courseTitle: string;
}

type PurchaseState = "idle" | "loading_status" | "purchasing" | "purchased" | "pending" | "gated";

export default function CoursePurchaseAction({
  courseId,
  price,
  courseTitle,
}: CoursePurchaseActionProps) {
  const [state, setState] = useState<PurchaseState>("idle");
  const [escrowOrderId, setEscrowOrderId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) return;

    setState("loading_status");
    fetchBackend(`/academy/courses/${courseId}/purchase-status`)
      .then(async (res) => {
        if (!active || !res.ok) {
          if (active) setState("idle");
          return;
        }
        const data = await res.json();
        if (!active) return;
        if (data.purchasingEnabled === false && !data.purchased && !data.inProgress) {
          setState("gated");
          return;
        }
        if (data.purchased) {
          setEscrowOrderId(data.escrowOrderId ?? null);
          setState("purchased");
        } else if (data.inProgress) {
          setEscrowOrderId(data.escrowOrderId ?? null);
          setState("pending");
        } else {
          setState("idle");
        }
      })
      .catch(() => {
        if (active) setState("idle");
      });

    return () => {
      active = false;
    };
  }, [courseId]);

  if (!courseId) {
    return null;
  }

  const handlePurchase = async () => {
    setError(null);
    setFeedback(null);

    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) {
      setError("Please sign in to purchase this course.");
      return;
    }

    setState("purchasing");
    try {
      const res = await fetchBackend(`/academy/courses/${courseId}/purchase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `web-${courseId}-${Date.now()}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 503) {
        setState("gated");
        setFeedback(
          data.error || "Course purchasing will open once Phase 6 entitlement access is active."
        );
        return;
      }
      if (!res.ok) {
        setState("idle");
        setError(data.error || `Failed to purchase "${courseTitle}".`);
        return;
      }
      setEscrowOrderId(data.escrowOrderId ?? null);
      setState("purchased");
      setFeedback(
        `Escrow order #${data.escrowOrderId} funded (${price ?? ""} ETB). Course access will unlock once Phase 6 entitlements are enabled.`
      );
    } catch {
      setState("idle");
      setError("Network error while submitting purchase. Please try again.");
    }
  };

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {state === "purchased" ? (
          <span className="inline-flex items-center gap-2 rounded-xl border border-[#159B87]/50 bg-[#159B87]/15 px-4 py-2 text-xs font-bold text-[#159B87]">
            <CheckCircle2 size={15} />
            <span>
              Already Purchased{escrowOrderId ? ` (Order #${escrowOrderId})` : ""}
            </span>
          </span>
        ) : state === "pending" ? (
          <span className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs font-bold text-[#D4AF37]">
            <Clock size={15} />
            <span>
              Purchase Pending{escrowOrderId ? ` (Order #${escrowOrderId})` : ""}
            </span>
          </span>
        ) : state === "gated" ? (
          <span className="inline-flex items-center gap-2 rounded-xl border border-slate-600/50 bg-slate-800/60 px-4 py-2 text-xs font-semibold text-slate-300">
            Purchasing Pending Phase 6 Activation
          </span>
        ) : (
          <button
            type="button"
            disabled={state === "purchasing" || state === "loading_status"}
            onClick={handlePurchase}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] disabled:opacity-60 transition"
          >
            {state === "purchasing" || state === "loading_status" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ShoppingBag size={14} />
            )}
            <span>
              {state === "purchasing"
                ? "Processing Escrow..."
                : price
                ? `Purchase Course · ${price.toLocaleString()} ETB`
                : "Purchase Course"}
            </span>
          </button>
        )}
      </div>

      {feedback && (
        <p className="text-xs text-[#159B87]" role="status">
          {feedback}
        </p>
      )}
      {error && (
        <p className="text-xs text-rose-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
