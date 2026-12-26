"use client";

import React from "react";
import Link from "next/link";
import { Clock, Globe2, Layers, UserCheck } from "lucide-react";
import CourseArtwork from "./CourseArtwork";
import { resolveImageUrl } from "@/lib/api";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseCardProps {
  course: PreviewCourseItem;
  onSelect: (course: PreviewCourseItem) => void;
}

export default function CourseCard({ course, onSelect }: CourseCardProps) {
  const isActive = course.status === "Active";

  const cardContent = (
    <>
      {/* Course Cover Image (or fallback illustration) + Status Overlay */}
      <div className="relative w-full">
        {course.coverImageUrl ? (
          <div className="aspect-[16/10] w-full overflow-hidden bg-[#0B0F17]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolveImageUrl(course.coverImageUrl)}
              alt={course.title}
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
        ) : (
          <CourseArtwork variant={course.artworkVariant} />
        )}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="rounded-full border border-[#D4AF37]/40 bg-[#0B0F17]/90 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] backdrop-blur-sm">
            {course.level}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide text-white shadow-sm ${
              isActive ? "bg-[#159B87]" : "bg-slate-500"
            }`}
          >
            {course.status}
          </span>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
        <div className="space-y-2">
          <p className="text-[12px] font-bold uppercase tracking-wider text-[#38D4BC]">
            {course.category}
          </p>
          <h3 className="text-lg font-bold leading-snug text-white transition-colors group-hover:text-[#D4AF37]">
            {course.title}
          </h3>
          <p className="line-clamp-3 text-sm leading-relaxed text-slate-400">
            {course.shortDescription}
          </p>
        </div>

        {/* Metadata Footer */}
        <div className="space-y-3 border-t border-[#263342] pt-3">
          <div className="flex items-center justify-between gap-2 text-[12px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 truncate">
              <UserCheck size={13} className="text-[#D4AF37] shrink-0" />
              <span className="truncate">{course.instructorPlaceholder}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-300">
              <Globe2 size={12} className="text-[#159B87]" />
              <span>{course.language}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#263342] bg-[#0B0F17] px-3 py-1 text-[12px] font-semibold text-slate-200">
              <Layers size={12} className="text-[#159B87]" />
              <span>{course.phasesCount} Phases</span>
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#159B87]/30 bg-[#159B87]/10 px-3 py-1 text-[12px] font-semibold text-[#38D4BC]">
              <Clock size={12} />
              <span>{course.duration}</span>
            </span>
          </div>
        </div>
      </div>
    </>
  );

  const cardClassName =
    "group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#263342] bg-[#17212D] text-left shadow-[0_10px_28px_rgba(3,7,18,0.18)] transition-all duration-200 hover:-translate-y-1 hover:border-[#D4AF37]/70 hover:shadow-[0_16px_36px_rgba(3,7,18,0.32)] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]";

  if (course.slug) {
    return (
      <Link href={`/educational-videos/${course.slug}`} className={cardClassName}>
        {cardContent}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(course)}
      className={cardClassName}
    >
      {cardContent}
    </button>
  );
}
