import { notFound } from "next/navigation";
import CourseTopicVideoPlayer from "@/features/academy/CourseTopicVideoPlayer";
import { LiveCourseVideoClient } from "@/features/academy/LiveAcademyLoaders";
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

  if (
    !Number.isInteger(phaseNumber) ||
    !Number.isInteger(topicNumber) ||
    !Number.isInteger(videoNumber) ||
    phaseNumber <= 0 ||
    topicNumber <= 0 ||
    videoNumber <= 0
  ) {
    notFound();
  }

  if (!course) {
    return (
      <LiveCourseVideoClient
        slug={slug}
        phaseNumber={phaseNumber}
        topicNumber={topicNumber}
        videoNumber={videoNumber}
      />
    );
  }

  const phase = course.phases?.find((item) => item.phaseNumber === phaseNumber);
  const topic = phase?.topics[topicNumber - 1];
  const video = topic?.videos[videoNumber - 1];

  if (!phase || !topic || !video) {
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
