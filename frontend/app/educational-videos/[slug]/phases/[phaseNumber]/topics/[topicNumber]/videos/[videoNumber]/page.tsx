import { notFound } from "next/navigation";
import CourseTopicVideoPlayer from "@/features/academy/CourseTopicVideoPlayer";
import { getPreviewCourseBySlug } from "@/features/academy/previewCourses";

export default async function CourseTopicVideoPage({
  params,
}: {
  params: Promise<{
    slug: string;
    phaseNumber: string;
    topicNumber: string;
    videoNumber: string;
  }>;
}) {
  const {
    slug,
    phaseNumber: phaseNumberParam,
    topicNumber: topicNumberParam,
    videoNumber: videoNumberParam,
  } = await params;
  const course = getPreviewCourseBySlug(slug);
  const phaseNumber = Number(phaseNumberParam);
  const topicNumber = Number(topicNumberParam);
  const videoNumber = Number(videoNumberParam);
  const phase = course?.phases?.find((item) => item.phaseNumber === phaseNumber);
  const topic = phase?.topics[topicNumber - 1];
  const video = topic?.videos[videoNumber - 1];

  if (
    !course ||
    !phase ||
    !topic ||
    !video ||
    !Number.isInteger(phaseNumber) ||
    !Number.isInteger(topicNumber) ||
    !Number.isInteger(videoNumber)
  ) {
    notFound();
  }

  return (
    <CourseTopicVideoPlayer
      course={course}
      courseSlug={slug}
      phase={phase}
      topic={topic}
      videoUrl={video.url}
      videoTitle={video.title}
      topicNumber={topicNumber}
      videoNumber={videoNumber}
    />
  );
}
