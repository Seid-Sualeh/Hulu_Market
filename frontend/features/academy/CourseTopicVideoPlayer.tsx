import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type {
  PreviewCourseItem,
  PreviewCoursePhase,
  PreviewCourseTopic,
} from "./previewCourses";
import { resolveCourseVideoSource } from "./courseVideoSource";
import CourseVideoPlayerFrame from "./CourseVideoPlayerFrame";
import CourseVideoList from "./CourseVideoList";
import AcademyPageShell from "./AcademyPageShell";

interface CourseTopicVideoPlayerProps {
  course: PreviewCourseItem;
  courseSlug: string;
  phase: PreviewCoursePhase;
  topic: PreviewCourseTopic;
  videoUrl: string;
  videoTitle: string;
  topicNumber: number;
  videoNumber: number;
}

export default function CourseTopicVideoPlayer({
  course,
  courseSlug,
  phase,
  topic,
  videoUrl,
  videoTitle,
  topicNumber,
  videoNumber,
}: CourseTopicVideoPlayerProps) {
  const topicHref = `/educational-videos/${courseSlug}/phases/${phase.phaseNumber}`;
  const source = resolveCourseVideoSource(videoUrl);

  return (
    <AcademyPageShell className="max-w-5xl space-y-6 sm:space-y-8">
      <nav aria-label="Video navigation" className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          href="/educational-videos"
          className="text-slate-400 transition hover:text-white"
        >
          Courses
        </Link>
        <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
        <Link
          href={`/educational-videos/${courseSlug}`}
          className="text-slate-400 transition hover:text-white"
        >
          Phases
        </Link>
        <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
        <Link
          href={topicHref}
          className="inline-flex min-h-10 items-center gap-1 font-medium text-slate-300 transition hover:text-white"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Phase {phase.phaseNumber}
        </Link>
      </nav>

      <section aria-labelledby="topic-title-heading" className="space-y-5">
        <h1 id="topic-title-heading" className="text-2xl font-bold text-white sm:text-3xl">
          {topic.title}
        </h1>

        <CourseVideoPlayerFrame source={source} title={videoTitle} />

        <div className="space-y-2 rounded-xl border border-[#263342] bg-[#17212D] p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-400">
            {course.title} <span aria-hidden="true">·</span> Phase {phase.phaseNumber}
          </p>
          <h2 className="text-lg font-semibold text-white sm:text-xl">
            {videoTitle}
          </h2>
          <p className="sr-only">
            Topic {topicNumber}: {topic.title}
          </p>
        </div>

        <CourseVideoList
          courseSlug={courseSlug}
          phaseNumber={phase.phaseNumber}
          topicNumber={topicNumber}
          videoNumber={videoNumber}
          videos={topic.videos}
        />
      </section>
    </AcademyPageShell>
  );
}
