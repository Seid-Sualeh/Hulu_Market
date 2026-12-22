"use client";

import React from "react";
import Link from "next/link";
import { Clock, Globe2, Layers, UserCheck } from "lucide-react";
import CourseArtwork from "./CourseArtwork";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseCardProps {
  course: PreviewCourseItem;
  onSelect: (course: PreviewCourseItem) => void;
}

export default function CourseCard({ course, onSelect }: CourseCardProps) {
  const isActive = course.status === "Active";

  const cardContent = (
    <>
      {/* Original Cover Illustration + Status Overlay */}
      <div className="relative w-full">
        <CourseArtwork variant={course.artworkVariant} />
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#0B0F17]/85 border border-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#D4AF37] backdrop-blur-sm">
            {course.level}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-sm ${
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
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#159B87]">
            {course.category}
          </p>
          <h3 className="text-base sm:text-lg font-bold leading-snug text-[#0B0F17] group-hover:text-[#9A7B16] transition-colors">
            {course.title}
          </h3>
          <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 line-clamp-3">
            {course.shortDescription}
          </p>
        </div>

        {/* Metadata Footer */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 truncate">
              <UserCheck size={13} className="text-[#D4AF37] shrink-0" />
              <span className="truncate">{course.instructorPlaceholder}</span>
            </span>
            <span className="inline-flex items-center gap-1 shrink-0 text-slate-600 font-medium">
              <Globe2 size={12} className="text-[#159B87]" />
              <span>{course.language}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-[#0B0F17]">
              <Layers size={12} className="text-[#159B87]" />
              <span>{course.phasesCount} Phases</span>
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#159B87]/10 px-3 py-1 text-[11px] font-semibold text-[#159B87]">
              <Clock size={12} />
              <span>{course.duration}</span>
            </span>
          </div>
        </div>
      </div>
    </>
  );

  const cardClassName =
    "group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-[0_2px_12px_rgba(11,15,23,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37] hover:shadow-[0_12px_28px_rgba(11,15,23,0.12)] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]";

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
