"use client";

import { Search, X } from "lucide-react";

interface HelpSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
}

export default function HelpSearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = "Search guides, escrow rules, Telegram transfers, deposits...",
}: HelpSearchBarProps) {
  return (
    <form
      role="search"
      aria-label="Search Help Center guides"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="relative w-full max-w-2xl"
    >
      <label htmlFor="help-search-input" className="sr-only">
        Search Help Center guides
      </label>
      <Search
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 size-4 text-slate-400"
        aria-hidden="true"
      />
      <input
        id="help-search-input"
        type="search"
        value={value}
        maxLength={100}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-2xl border border-white/15 bg-[#0a0e16]/90 py-3.5 pl-11 pr-11 text-sm text-white placeholder-slate-400 shadow-inner focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 transition"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search query"
          className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
