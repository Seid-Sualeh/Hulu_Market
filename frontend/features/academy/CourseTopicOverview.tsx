import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  FileText,
  Play,
} from "lucide-react";
import type { ReactNode } from "react";
import CoursePhaseIcon from "./CoursePhaseIcon";
import type { PreviewCourseItem, PreviewCoursePhase } from "./previewCourses";

function ResourceAccordion({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group overflow-hidden rounded-lg border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-[#F1F1F1] px-4 py-3 text-sm font-medium text-slate-700 marker:hidden">
        <span className="inline-flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={17}
          className="shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-slate-100 px-4 py-4">{children}</div>
    </details>
  );
}

interface CourseTopicOverviewProps {
  course: PreviewCourseItem;
  phase: PreviewCoursePhase;
  courseSlug: string;
}

export default function CourseTopicOverview({
  course,
  phase,
  courseSlug,
}: CourseTopicOverviewProps) {
  const courseHref = `/educational-videos/${courseSlug}`;

  const resourceLink = (url: string, label: string) => {
    if (!url.trim()) {
      return (
        <span className="text-xs text-slate-400">
          Add {label.toLowerCase()} URL in previewCourses.ts
        </span>
      );
    }

    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-sm font-medium text-[#159B87] underline-offset-2 hover:underline"
      >
        Open {label}
        <ExternalLink size={13} aria-hidden="true" />
      </a>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 rounded-3xl bg-[#F7F7F7] p-4 pb-20 text-[#0B0F17] sm:space-y-10 sm:p-8">
      <nav aria-label="Course navigation">
        <Link
          href={courseHref}
          className="inline-flex items-center gap-2 rounded-lg px-1 py-1 text-sm font-medium text-slate-600 transition hover:text-[#0B0F17] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
        >
          <ArrowLeft size={14} />
          <span>All phases</span>
        </Link>
      </nav>

      <header className="mx-auto max-w-3xl space-y-4 px-1 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full border-2 border-[#D4AF37]/60 bg-white">
          <CoursePhaseIcon iconKey={phase.iconKey} className="size-9" />
        </div>
        <p className="text-xs font-semibold text-slate-500">{course.title}</p>
        <h1 className="text-xl font-semibold leading-snug text-[#0B0F17] sm:text-2xl">
          Phase {phase.phaseNumber}: {phase.title}
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
          {phase.shortDescription}
        </p>
      </header>

      <section
        aria-label={`Topics in Phase ${phase.phaseNumber}`}
        className="space-y-4"
      >
        {phase.topics.map((topic, index) => (
          <details
            key={topic.title}
            className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            open={index === 0}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 bg-[#F8DDBB] px-5 py-4 text-sm font-semibold text-[#0B0F17] marker:hidden sm:px-7">
              <span>Topic {index + 1}: {topic.title}</span>
              <ChevronDown
                aria-hidden="true"
                size={18}
                className="shrink-0 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="space-y-3 border-t border-slate-100 px-5 py-5 sm:px-7">
              <ResourceAccordion
                title="Videos"
                icon={
                  <span className="grid size-5 place-items-center rounded bg-rose-500 text-white">
                    <Play size={11} fill="currentColor" />
                  </span>
                }
              >
                {topic.videos.length > 0 ? (
                  <ul className="space-y-2">
                    {topic.videos.map((video, videoIndex) => (
                      <li key={`${topic.title}-${videoIndex}`}>
                        <Link
                          href={`/educational-videos/${courseSlug}/phases/${phase.phaseNumber}/topics/${index + 1}/videos/${videoIndex + 1}`}
                          className="inline-flex items-center gap-2 text-sm font-medium text-[#159B87] underline-offset-2 hover:underline"
                        >
                          <span className="grid size-5 place-items-center rounded bg-rose-500 text-white">
                            <Play size={11} fill="currentColor" />
                          </span>
                          {video.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg bg-[#F1F1F1] px-4 py-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded bg-rose-500 text-white">
                      <Play size={15} fill="currentColor" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-700">
                        Video link placeholder
                      </p>
                      <p className="text-xs text-slate-400">
                        Add video URLs in previewCourses.ts
                      </p>
                    </div>
                  </div>
                )}
              </ResourceAccordion>

              <ResourceAccordion
                title="Class notes"
                icon={<FileText size={16} className="text-blue-500" />}
              >
                {topic.notesUrl.trim() ? (
                  resourceLink(topic.notesUrl, "Class notes")
                ) : (
                  <div className="flex items-center gap-3 rounded-lg bg-[#F1F1F1] px-4 py-3">
                    <FileText size={19} className="shrink-0 text-blue-500" />
                    <div>
                      <p className="text-sm font-medium text-slate-700">
                        Notes link placeholder
                      </p>
                      <p className="text-xs text-slate-400">
                        Add the notes URL in previewCourses.ts
                      </p>
                    </div>
                  </div>
                )}
              </ResourceAccordion>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
