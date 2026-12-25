import { notFound } from "next/navigation";
import CourseTopicOverview from "@/features/academy/CourseTopicOverview";
import { LiveCoursePhaseClient } from "@/features/academy/LiveAcademyLoaders";
import { getPreviewCourseBySlug } from "@/features/academy/previewCourses";

export default async function CoursePhaseTopicsPage({
  params,
}: {
  params: Promise<{ slug: string; phaseNumber: string }>;
}) {
  const { slug, phaseNumber: phaseNumberParam } = await params;
  const course = getPreviewCourseBySlug(slug);
  const phaseNumber = Number(phaseNumberParam);

  if (!Number.isInteger(phaseNumber) || phaseNumber <= 0) {
    notFound();
  }

  if (!course) {
    return <LiveCoursePhaseClient slug={slug} phaseNumber={phaseNumber} />;
  }

  const phase = course.phases?.find(
    (coursePhase) => coursePhase.phaseNumber === phaseNumber
  );

  if (!phase) {
    notFound();
  }

  return <CourseTopicOverview course={course} phase={phase} courseSlug={slug} />;
}
