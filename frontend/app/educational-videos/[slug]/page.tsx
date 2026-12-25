import CourseOverview from "@/features/academy/CourseOverview";
import { LiveCourseOverviewClient } from "@/features/academy/LiveAcademyLoaders";
import { getPreviewCourseBySlug } from "@/features/academy/previewCourses";

export default async function CourseOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const course = getPreviewCourseBySlug(slug);

  if (!course) {
    return <LiveCourseOverviewClient slug={slug} />;
  }

  return <CourseOverview course={course} />;
}
