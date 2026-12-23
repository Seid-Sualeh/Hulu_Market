import { notFound } from "next/navigation";
import CourseTopicOverview from "@/features/academy/CourseTopicOverview";
import { getPreviewCourseBySlug } from "@/features/academy/previewCourses";

export default async function CoursePhaseTopicsPage({
  params,
}: {
  params: Promise<{ slug: string; phaseNumber: string }>;
}) {
  const { slug, phaseNumber: phaseNumberParam } = await params;
  const course = getPreviewCourseBySlug(slug);
  const phaseNumber = Number(phaseNumberParam);
  const phase = course?.phases?.find(
    (coursePhase) => coursePhase.phaseNumber === phaseNumber
  );

  if (!course || !phase || !Number.isInteger(phaseNumber)) {
    notFound();
  }

  return <CourseTopicOverview course={course} phase={phase} courseSlug={slug} />;
}
