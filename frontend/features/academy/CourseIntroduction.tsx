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
      <p className="text-sm leading-relaxed text-slate-600 md:text-xl">
        {course.summary}
      </p>
    </section>
  );
}
