"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Layers } from "lucide-react";
import { resolveImageUrl } from "@/lib/api";
import CourseIntroduction from "./CourseIntroduction";
import CoursePurchaseAction from "./CoursePurchaseAction";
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
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-400 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
        >
          <ArrowLeft size={14} />
          <span>All courses</span>
        </Link>
      </nav>

      <header className="flex flex-col items-start gap-4 border-b border-[#263342] pb-6 px-1 sm:flex-row">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37] sm:size-24">
          {course.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolveImageUrl(course.coverImageUrl)}
              alt={`${course.title} course cover`}
              className="size-full object-cover"
            />
          ) : (
            <Layers size={28} strokeWidth={2} />
          )}
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
            {course.title}
          </h1>
          <CourseIntroduction course={course} />
          <CoursePurchaseAction
            courseId={course.courseId}
            price={course.price}
            courseTitle={course.title}
          />
        </div>
      </header>
    </div>
  );
}
