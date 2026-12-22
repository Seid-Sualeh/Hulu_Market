import React from "react";
import CoursePhaseCard from "./CoursePhaseCard";
import type { PreviewCoursePhase } from "./previewCourses";

interface CoursePhaseListProps {
  phases: PreviewCoursePhase[];
}

export default function CoursePhaseList({ phases }: CoursePhaseListProps) {
  return (
    <section aria-label="Course phases" className="space-y-4">
      {phases.map((phase) => (
        <CoursePhaseCard key={phase.phaseNumber} phase={phase} />
      ))}
    </section>
  );
}
