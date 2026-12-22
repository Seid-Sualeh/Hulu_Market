"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Smartphone } from "lucide-react";
import CourseIntroduction from "./CourseIntroduction";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseHeaderProps {
  course: PreviewCourseItem;
}

export default function CourseHeader({ course }: CourseHeaderProps) {
  return (
    <div className="space-y-5">
      <nav aria-label="Course navigation">
        <Link
          href="/educational-videos"
          className="inline-flex items-center gap-2 rounded-lg px-1 py-1 text-sm font-medium text-slate-600 transition hover:text-[#0B0F17] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
        >
          <ArrowLeft size={14} />
          <span>All courses</span>
        </Link>
      </nav>

      <header className="flex items-start gap-4 px-1">
        <div className="grid size-12 shrink-0 place-items-center rounded-full bg-[#F7F0FF] text-[#D97706] sm:size-14">
          <Smartphone size={25} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-[#0B0F17] md:text-4xl">
            {course.title}
          </h1>
          <CourseIntroduction course={course} />
        </div>
      </header>
    </div>
  );
}
