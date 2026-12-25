"use client";

import React, { useEffect } from "react";
import { Clock, Globe2, Info, Layers, UserCheck, X } from "lucide-react";
import CourseArtwork from "./CourseArtwork";
import CoursePurchaseAction from "./CoursePurchaseAction";
import type { PreviewCourseItem } from "./previewCourses";

interface CoursePreviewModalProps {
  course: PreviewCourseItem | null;
  onClose: () => void;
}

export default function CoursePreviewModal({
  course,
  onClose,
}: CoursePreviewModalProps) {
  useEffect(() => {
    if (!course) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [course, onClose]);

  if (!course) return null;

  const isActive = course.status === "Active";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#263342] bg-[#17212D] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Artwork Header */}
        <div className="relative">
          <CourseArtwork variant={course.artworkVariant} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close course overview"
            className="absolute top-3 right-3 rounded-xl bg-[#0B0F17]/80 p-2 text-white hover:bg-[#0B0F17] transition"
          >
            <X size={16} />
          </button>
          <span className="absolute top-3 left-3 rounded-full bg-[#0B0F17]/85 border border-[#D4AF37]/40 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
            Preview Overview
          </span>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#159B87]">
              {course.category}
            </span>
            <span
              className={`rounded-full px-3 py-0.5 text-[11px] font-bold text-white ${
                isActive ? "bg-[#159B87]" : "bg-slate-500"
              }`}
            >
              {course.status}
            </span>
          </div>

          <h2 id="course-preview-title" className="text-2xl font-bold text-white">
            {course.title}
          </h2>

          <p className="text-sm leading-relaxed text-slate-300">{course.summary}</p>

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#263342] bg-[#0B0F17] p-3.5 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2 text-slate-300">
              <UserCheck size={14} className="text-[#D4AF37] shrink-0" />
              <span className="truncate">{course.instructorPlaceholder}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Globe2 size={14} className="text-[#159B87] shrink-0" />
              <span>{course.language}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Layers size={14} className="text-[#159B87] shrink-0" />
              <span>
                {course.phasesCount} Phases · {course.level}
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <Clock size={14} className="text-[#D4AF37] shrink-0" />
              <span>Duration: {course.duration}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 p-3.5 text-xs text-slate-700">
            <Info size={16} className="text-[#9A7B16] shrink-0 mt-0.5" />
            <p>
              <strong className="text-[#0B0F17]">Phase 1B Visual Preview:</strong> Course
              enrollment, purchasing, course phases, and video lessons are not yet active.
            </p>
          </div>

          <CoursePurchaseAction
            courseId={course.courseId}
            price={course.price}
            courseTitle={course.title}
          />

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#0B0F17] px-5 py-2.5 text-xs font-bold text-[#D4AF37] hover:bg-[#141d2e] transition"
            >
              Close Preview
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
