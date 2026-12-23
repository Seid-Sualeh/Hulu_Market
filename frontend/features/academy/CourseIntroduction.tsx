import React from "react";
import type { PreviewCourseItem } from "./previewCourses";

interface CourseIntroductionProps {
  course: PreviewCourseItem;
}

export default function CourseIntroduction({ course }: CourseIntroductionProps) {
  return (
    <section
      aria-labelledby="course-intro-heading"
      className="mt-3"
    >
      <h2 id="course-intro-heading" className="sr-only">
        Course introduction
      </h2>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-400 sm:text-base">
        {course.summary}
      </p>
    </section>
  );
}
