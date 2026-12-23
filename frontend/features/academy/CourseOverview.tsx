"use client";

import React from "react";
import CourseHeader from "./CourseHeader";
import CoursePhaseList from "./CoursePhaseList";
import AcademyPageShell from "./AcademyPageShell";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseOverviewProps {
  course: PreviewCourseItem;
}

export default function CourseOverview({ course }: CourseOverviewProps) {
  const phases = course.phases ?? [];

  return (
    <AcademyPageShell className="space-y-8 sm:space-y-10">
      <CourseHeader course={course} />

      {phases.length > 0 && course.slug ? (
        <CoursePhaseList courseSlug={course.slug} phases={phases} />
      ) : (
        <section className="space-y-2 rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center shadow-sm">
          <h2 className="text-base font-bold">Course Phases Coming Soon</h2>
          <p className="text-sm text-slate-400">
            Detailed phases for {course.title} have not been added to the Phase 2 preview dataset
            yet.
          </p>
        </section>
      )}
    </AcademyPageShell>
  );
}
