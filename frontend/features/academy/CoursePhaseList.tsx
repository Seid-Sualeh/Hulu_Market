import React from "react";
import CoursePhaseCard from "./CoursePhaseCard";
import type { PreviewCoursePhase } from "./previewCourses";

interface CoursePhaseListProps {
  courseSlug: string;
  phases: PreviewCoursePhase[];
}

export default function CoursePhaseList({
  courseSlug,
  phases,
}: CoursePhaseListProps) {
  return (
    <section aria-label="Course phases" className="space-y-4">
      {phases.map((phase) => (
        <CoursePhaseCard
          key={phase.phaseNumber}
          phase={phase}
          href={`/educational-videos/${courseSlug}/phases/${phase.phaseNumber}`}
        />
      ))}
    </section>
  );
}
