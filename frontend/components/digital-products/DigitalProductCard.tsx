"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText,
  BookOpen,
  Presentation,
  Archive,
  File,
  Globe,
  Star,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import type { DigitalProductItem } from "./types";
import { resolveImageUrl, fetchBackend } from "@/lib/api";

interface DigitalProductCardProps {
  product: DigitalProductItem;
}

export default function DigitalProductCard({ product }: DigitalProductCardProps) {
  const [starred, setStarred] = useState(false);
  const displayTitle = product.title || product.name || "Untitled Digital Product";
  const rawFormat = (product.file_format || "PDF").toUpperCase();

  // Sync star status from localStorage
  useEffect(() => {
    const checkStarred = () => {
      try {
        const stored = localStorage.getItem("hulu_favorites");
        if (stored) {
          const parsed = JSON.parse(stored);
          const isFav =
            Array.isArray(parsed) &&
            parsed.some(
              (item: any) =>
                String(item.id) === String(product.id) ||
                String(item.channel_id) === String(product.id) ||
                (item.title &&
                  String(item.title).toLowerCase() === displayTitle.toLowerCase())
            );
          setStarred(isFav);
        } else {
          setStarred(false);
        }
      } catch {
        setStarred(false);
      }
    };

    checkStarred();
    window.addEventListener("hulu_favorites_updated", checkStarred);
    window.addEventListener("storage", checkStarred);
    return () => {
      window.removeEventListener("hulu_favorites_updated", checkStarred);
      window.removeEventListener("storage", checkStarred);
    };
  }, [product.id, displayTitle]);

  const toggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    try {
      const stored = localStorage.getItem("hulu_favorites");
      let currentList = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(currentList)) currentList = [];

      const rawUser = localStorage.getItem("hulu_user");
      const userId = rawUser ? JSON.parse(rawUser)?.id : null;

      const exists = currentList.some(
        (item: any) =>
          String(item.id) === String(product.id) ||
          String(item.channel_id) === String(product.id) ||
          (item.title &&
            String(item.title).toLowerCase() === displayTitle.toLowerCase())
      );

      if (exists) {
        currentList = currentList.filter(
          (item: any) =>
            String(item.id) !== String(product.id) &&
            String(item.channel_id) !== String(product.id) &&
            !(
              item.title &&
              String(item.title).toLowerCase() === displayTitle.toLowerCase()
            )
        );
        setStarred(false);
        if (userId) {
          fetchBackend(`user/favorites/${product.id}?userId=${userId}`, {
            method: "DELETE",
          }).catch(() => {});
        }
      } else {
        const newFav = {
          id: product.id,
          channel_id: product.id,
          dbId: product.id,
          title: displayTitle,
          name: displayTitle,
          category: product.category || "Ebooks & Digital Products",
          categorySlug: "ebooks-digital",
          subcategory: product.subcategory || "Digital Product",
          file_format: product.file_format || "PDF",
          price: product.price,
          screenshot_url: product.screenshot_url,
          savedDate: "Saved just now",
          verified: true,
        };
        currentList = [newFav, ...currentList];
        setStarred(true);
        if (userId) {
          fetch("user/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, channelId: product.id }),
          }).catch(() => {});
        }
      }

      localStorage.setItem("hulu_favorites", JSON.stringify(currentList));
      window.dispatchEvent(new Event("hulu_favorites_updated"));
    } catch (err) {
      console.error("Failed to update favorites in localStorage", err);
    }
  };

  const formatConfig = (() => {
    switch (rawFormat) {
      case "PDF":
        return {
          name: "PDF",
          ribbonClass: "bg-[#E42528] text-white",
          placeholderGradient: "from-rose-950 via-slate-900 to-black",
          coverBorder: "border-rose-500/40",
          icon: <FileText className="size-4 text-white" />,
        };
      case "DOC":
      case "DOCX":
        return {
          name: "DOCX",
          ribbonClass: "bg-[#2B579A] text-white",
          placeholderGradient: "from-blue-950 via-slate-900 to-black",
          coverBorder: "border-blue-500/40",
          icon: <FileText className="size-4 text-white" />,
        };
      case "PPT":
      case "PPTX":
        return {
          name: "PPTX",
          ribbonClass: "bg-[#D24726] text-white",
          placeholderGradient: "from-orange-950 via-slate-900 to-black",
          coverBorder: "border-orange-500/40",
          icon: <Presentation className="size-4 text-white" />,
        };
      case "ZIP":
      case "RAR":
        return {
          name: "ZIP",
          ribbonClass: "bg-[#D97706] text-white",
          placeholderGradient: "from-amber-950 via-slate-900 to-black",
          coverBorder: "border-amber-500/40",
          icon: <Archive className="size-4 text-white" />,
        };
      case "EPUB":
        return {
          name: "EPUB",
          ribbonClass: "bg-gradient-to-t from-[#6D28D9] to-[#8B5CF6] text-white",
          placeholderGradient: "from-purple-950 via-slate-900 to-black",
          coverBorder: "border-purple-500/40",
          icon: <BookOpen className="size-4 text-white" />,
        };
      default:
        return {
          name: rawFormat || "FILE",
          ribbonClass: "bg-slate-700 text-white",
          placeholderGradient: "from-slate-800 via-slate-900 to-black",
          coverBorder: "border-slate-500/40",
          icon: <File className="size-4 text-white" />,
        };
    }
  })();

  const resolvedImage = resolveImageUrl(product.screenshot_url);
  const pagesLabel =
    product.page_count && Number(product.page_count) > 0
      ? `${product.page_count} Pages`
      : `${rawFormat} File`;

  return (
    <Link
      href={`/digital-products/${product.id}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10151f] shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-[#D4AF37]/40 hover:shadow-2xl hover:shadow-black/10 block"
    >
      {/* Cover Image / Placeholder */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-800/90">
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0d14] via-transparent to-transparent" />

        {resolvedImage ? (
          <img
            src={resolvedImage}
            alt={displayTitle}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            onError={(e) => {
              const target = e.currentTarget as HTMLImageElement;
              target.style.display = "none";
              const fallback = target.parentElement?.querySelector(".cover-placeholder");
              if (fallback) fallback.classList.remove("hidden");
            }}
          />
        ) : null}

        <div
          className={`cover-placeholder size-full flex flex-col items-center justify-between p-2 select-none relative bg-gradient-to-b ${formatConfig.placeholderGradient} text-white ${
            resolvedImage ? "hidden" : ""
          }`}
        >
          <span className="text-[9px] font-bold tracking-wider uppercase text-white/70">
            {formatConfig.name}
          </span>
          <div className="my-auto drop-shadow-md opacity-90">
            {formatConfig.icon}
          </div>
          <span className="text-[8px] font-extrabold tracking-widest uppercase text-white/80 bg-white/10 px-1 py-0.5 rounded w-full text-center">
            COVER
          </span>
        </div>

        {/* Format ribbon (top-left) */}
        <span
          className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide shadow ${formatConfig.ribbonClass}`}
        >
          {formatConfig.icon} {formatConfig.name}
        </span>

        {/* Verified badge (top-right) */}
        <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-white shadow">
          <CheckCircle2 className="size-3" />
          Verified
        </span>

        {/* Favorite star (bottom-right) */}
        <button
          type="button"
          onClick={toggleFavorite}
          title={starred ? "Remove favorite" : "Add to favorites"}
          className="absolute right-3 bottom-3 grid size-9 place-items-center rounded-full bg-black/50 backdrop-blur-sm border border-white/10 text-slate-300 hover:text-amber-400 hover:bg-black/60 transition active:scale-90"
        >
          <Star
            size={16}
            className={
              starred
                ? "fill-amber-400 text-amber-400"
                : "text-slate-500 hover:text-slate-300"
            }
          />
        </button>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3
          className="truncate text-sm font-bold text-white leading-tight group-hover:text-[#D4AF37] transition-colors"
          title={displayTitle}
        >
          {displayTitle}
        </h3>

        <p className="line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">
          {product.description || "Verified digital resource ready for instant access."}
        </p>

        {/* Meta row: format | pages/size | language */}
        <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <FileText size={11} />
            {rawFormat}
          </span>
          <span className="h-3 w-px bg-white/10" />
          <span className="inline-flex items-center gap-1">
            <BookOpen size={11} />
            {pagesLabel}
          </span>
          <span className="h-3 w-px bg-white/10" />
          <span className="inline-flex items-center gap-1">
            <Globe size={11} />
            {product.language || "English"}
          </span>
        </div>

        {/* Footer: price + View Details */}
        <div className="mt-auto flex items-center justify-between border-t border-white/[0.06] pt-3">
          <span className="text-lg font-extrabold text-[#D4AF37] tracking-tight">
            {Number(product.price || 0).toLocaleString()}
            <span className="text-xs font-semibold text-slate-400 ml-1">ETB</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-lg shadow-[#D4AF37]/25 transition duration-200 hover:brightness-105"
          >
            <ArrowRight size={12} />
            <span>View Details</span>
          </span>
        </div>
      </div>
    </Link>
  );
}
