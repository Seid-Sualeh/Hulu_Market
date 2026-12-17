"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { fetchBackend } from "@/lib/api";

interface SuggestedGuide {
  slug: string;
  title: string;
  categoryName: string;
  platform?: string;
  url: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestedGuides?: SuggestedGuide[];
  uncertain?: boolean;
}

const MAX_MESSAGE_LENGTH = 800;

const SUGGESTED_QUESTIONS: string[] = [
  "How does Hulu Market escrow protect my order?",
  "How do I deposit funds and pay safely?",
  "How do I transfer a Telegram channel safely?",
  "How do digital product downloads work?",
  "ኤስክሮ እንዴት ይሰራል?",
];

export default function SupportAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const sendQuestion = async (rawQuestion: string, isRetry = false) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    if (trimmed.length < 2) {
      setErrorMessage("Please enter at least 2 characters.");
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setErrorMessage(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setErrorMessage(null);
    setLastFailedQuestion(null);

    const historySnapshot = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    if (!isRetry) {
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "user",
        content: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
    }

    setLoading(true);
    try {
      const res = await fetchBackend("/ai/support/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
        }),
      });

      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.data?.reply) {
        const msg =
          payload?.error ||
          "Our automated support assistant is temporarily unavailable. Please try again.";
        setErrorMessage(String(msg));
        setLastFailedQuestion(trimmed);
        return;
      }

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        content: String(payload.data.reply),
        suggestedGuides: Array.isArray(payload.data.suggestedGuides)
          ? payload.data.suggestedGuides
          : [],
        uncertain: Boolean(payload.data.uncertain),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setErrorMessage("Network error while reaching support assistant. Please retry.");
      setLastFailedQuestion(trimmed);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  };

  const handleReset = () => {
    if (loading) return;
    setMessages([]);
    setErrorMessage(null);
    setLastFailedQuestion(null);
    setInput("");
    inputRef.current?.focus();
  };

  return (
    <>
      {open && (
        <section
          ref={panelRef}
          role="dialog"
          aria-label="Hulu Market Automated Customer Support Assistant"
          className="fixed bottom-20 left-3 right-3 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex flex-col sm:w-[400px] h-[72vh] max-h-[600px] rounded-2xl border border-[#D4AF37]/35 bg-[#0f1623] text-slate-100 shadow-2xl shadow-black/60 overflow-hidden"
        >
          {/* Header */}
          <header className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#131b2b] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 shrink-0 rounded-xl bg-gradient-to-br from-[#f3d46b]/25 to-[#D4AF37]/10 border border-[#D4AF37]/50 grid place-items-center text-[#D4AF37]">
                <Sparkles className="size-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                  <span>Hulu AI</span>
                  <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    Support
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400 truncate">
                  Automated Assistant · Informational Only
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={loading}
                  title="Start new conversation"
                  aria-label="Start new conversation"
                  className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition"
                >
                  <RotateCcw className="size-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close support assistant"
                aria-label="Close support assistant"
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="size-4" />
              </button>
            </div>
          </header>

          {/* Safety notice bar */}
          <div className="flex items-center gap-2 border-b border-slate-800/80 bg-[#0b101b] px-4 py-2 text-[11px] text-slate-400">
            <ShieldCheck className="size-3.5 shrink-0 text-[#D4AF37]" />
            <span>
              Never share passwords, OTP codes, or 2FA credentials. For order actions, use your{" "}
              <Link
                href="/inbox"
                className="text-[#D4AF37] hover:underline font-medium"
                onClick={() => setOpen(false)}
              >
                Inbox
              </Link>
              .
            </span>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-800 bg-[#141d2e] p-3.5 text-xs leading-relaxed text-slate-300">
                  <p className="font-semibold text-white mb-1">
                    Selam! How can I help you today?
                  </p>
                  <p>
                    Ask me about buying, selling, escrow protection, deposits, social media
                    account transfers, or digital product downloads in English or Amharic.
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                    Suggested Questions
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendQuestion(q)}
                        className="group flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#131b2b] px-3 py-2 text-left text-xs text-slate-200 hover:border-[#D4AF37]/50 hover:bg-[#192338] disabled:opacity-50 transition"
                      >
                        <span className="line-clamp-2">{q}</span>
                        <ChevronRight className="size-3.5 shrink-0 text-slate-500 group-hover:text-[#D4AF37]" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      msg.role === "user"
                        ? "bg-[#D4AF37] text-[#0b0f17] font-medium rounded-br-sm"
                        : "bg-[#151e30] border border-slate-800 text-slate-100 rounded-bl-sm"
                    }`}
                  >
                    {msg.content}
                  </div>

                  {msg.role === "assistant" &&
                    msg.suggestedGuides &&
                    msg.suggestedGuides.length > 0 && (
                      <div className="mt-2 max-w-[92%] space-y-1">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <BookOpen className="size-3 text-[#D4AF37]" />
                          Related Help Guides
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.suggestedGuides.map((guide) => (
                            <Link
                              key={guide.slug}
                              href={guide.url}
                              onClick={() => setOpen(false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/30 bg-[#131b2b] px-2.5 py-1 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/10 transition"
                            >
                              <span className="truncate max-w-[220px]">{guide.title}</span>
                              <ChevronRight className="size-3 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-800 bg-[#151e30] px-3.5 py-2.5 text-xs text-slate-300">
                  <Loader2 className="size-3.5 animate-spin text-[#D4AF37]" />
                  <span>Checking Help Center &amp; preparing answer…</span>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-950/35 p-3 text-xs text-rose-200 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="size-4 shrink-0 text-rose-400 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
                {lastFailedQuestion && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void sendQuestion(lastFailedQuestion, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:opacity-50 transition"
                  >
                    <RefreshCw className="size-3" />
                    Retry
                  </button>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Footer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-800 bg-[#131b2b] p-3 space-y-2"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="hulu-support-input" className="sr-only">
                Ask Hulu Market Support
              </label>
              <textarea
                id="hulu-support-input"
                ref={inputRef}
                rows={2}
                maxLength={MAX_MESSAGE_LENGTH}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder="Ask a question (English or አማርኛ)…"
                disabled={loading}
                className="flex-1 resize-none rounded-xl border border-slate-700 bg-[#0b101b] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={loading || input.trim().length < 2}
                aria-label="Send message"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#D4AF37] text-[#0b0f17] hover:bg-[#e1be4c] disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                {loading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <Link
                href="/help"
                onClick={() => setOpen(false)}
                className="hover:text-[#D4AF37] transition"
              >
                Open Full Help Center →
              </Link>
              <span>
                {input.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        </section>
      )}

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Hulu AI Customer Support Assistant"
          className="group fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-2.5 rounded-full border border-[#D4AF37]/65 bg-gradient-to-r from-[#111827] via-[#172135] to-[#111827] pl-2 pr-4 py-2 text-left shadow-[0_10px_28px_-6px_rgba(212,175,55,0.45)] hover:border-[#D4AF37] hover:shadow-[0_12px_32px_-4px_rgba(212,175,55,0.6)] hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/60 transition-all duration-200"
        >
          <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#f5d774] via-[#D4AF37] to-[#9c7814] text-[#0b0f17] shadow-inner">
            <Sparkles className="size-4 transition-transform duration-200 group-hover:scale-110" />
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-[#111827]"
            />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-xs sm:text-sm font-bold tracking-wide text-white flex items-center gap-1">
              Hulu <span className="text-[#D4AF37]">AI</span>
            </span>
            <span className="text-[10px] font-medium text-slate-300">
              Ask Support
            </span>
          </span>
        </button>
      )}
    </>
  );
}
