import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronRight, Play } from "lucide-react";
import type {
  PreviewCourseItem,
  PreviewCoursePhase,
  PreviewCourseTopic,
} from "./previewCourses";
import { resolveCourseVideoSource } from "./courseVideoSource";
import CourseVideoPlayerFrame from "./CourseVideoPlayerFrame";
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

        <details
          open
          className="group overflow-hidden rounded-xl border border-[#263342] bg-[#17212D] shadow-sm"
        >
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 bg-[#17212D] px-5 py-4 text-sm font-semibold text-white marker:hidden transition hover:bg-[#1A2634] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4AF37] sm:px-7">
            <span className="inline-flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-md bg-[#159B87] text-white">
                <Play size={11} fill="currentColor" />
              </span>
              Videos
            </span>
            <ChevronDown
              size={18}
              aria-hidden="true"
              className="shrink-0 text-[#159B87] transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <ul className="divide-y divide-[#263342] px-5 sm:px-7">
            {topic.videos.map((video, videoIndex) => {
              const isCurrentVideo = videoIndex + 1 === videoNumber;

              return (
                <li key={`${video.title}-${videoIndex}`}>
                  <Link
                    href={`${topicHref}/topics/${topicNumber}/videos/${videoIndex + 1}`}
                    aria-current={isCurrentVideo ? "page" : undefined}
                    className={`flex items-center gap-3 py-4 text-sm transition ${
                      isCurrentVideo
                        ? "font-semibold text-[#B18428]"
                        : "text-slate-300 hover:text-[#38D4BC]"
                    }`}
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded ${
                        isCurrentVideo
                          ? "bg-[#D4AF37] text-white"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      <Play size={11} fill="currentColor" />
                    </span>
                    <span>{video.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
      </section>
    </AcademyPageShell>
  );
}
