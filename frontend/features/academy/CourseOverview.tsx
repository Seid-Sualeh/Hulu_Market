"use client";

import React from "react";
import CourseHeader from "./CourseHeader";
import CoursePhaseList from "./CoursePhaseList";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseOverviewProps {
  course: PreviewCourseItem;
}

export default function CourseOverview({ course }: CourseOverviewProps) {
  const phases = course.phases ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-8 rounded-3xl bg-[#F7F7F7] p-4 pb-20 text-[#0B0F17] sm:space-y-10 sm:p-8">
      <CourseHeader course={course} />

      {phases.length > 0 && course.slug ? (
        <CoursePhaseList courseSlug={course.slug} phases={phases} />
      ) : (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-base font-bold">Course Phases Coming Soon</h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Detailed phases for {course.title} have not been added to the Phase 2 preview dataset
            yet.
          </p>
        </section>
      )}
    </div>
  );
}
