import { notFound } from "next/navigation";
import CourseOverview from "@/features/academy/CourseOverview";
import { getPreviewCourseBySlug } from "@/features/academy/previewCourses";

export default async function CourseOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const course = getPreviewCourseBySlug(slug);

  if (!course) {
    notFound();
  }

  return <CourseOverview course={course} />;
}
