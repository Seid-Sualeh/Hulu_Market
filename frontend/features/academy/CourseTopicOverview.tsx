import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Play,
} from "lucide-react";
import type { ReactNode } from "react";
import CoursePhaseIcon from "./CoursePhaseIcon";
import AcademyPageShell from "./AcademyPageShell";
import type { PreviewCourseItem, PreviewCoursePhase } from "./previewCourses";

export interface CourseTopicLearningResource {
  id: number;
  title: string;
  originalFilename: string;
  fileFormat: string;
  fileSizeBytes: number;
}

function ResourceAccordion({
  title,
  icon,
  indicatorClassName = "text-slate-400",
  children,
}: {
  title: string;
  icon: ReactNode;
  indicatorClassName?: string;
  children: ReactNode;
}) {
  return (
    <details className="group/resource overflow-hidden rounded-xl border border-[#263342] bg-[#0B0F17]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-slate-200 marker:hidden hover:bg-[#17212D] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#159B87]">
        <span className="inline-flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={17}
          className={`shrink-0 ${indicatorClassName} transition-transform duration-200 group-open/resource:rotate-180`}
        />
      </summary>
      <div className="border-t border-[#263342] px-4 py-4">{children}</div>
    </details>
  );
}

interface CourseTopicOverviewProps {
  course: PreviewCourseItem;
  phase: PreviewCoursePhase;
  courseSlug: string;
  watchedVideoNumbersByTopic?: Record<number, number[]>;
  resourcesByTopic?: Record<number, CourseTopicLearningResource[]>;
  downloadingResourceId?: number | null;
  onDownloadResource?: (resource: CourseTopicLearningResource) => void;
}

export default function CourseTopicOverview({
  course,
  phase,
  courseSlug,
  watchedVideoNumbersByTopic,
  resourcesByTopic,
  downloadingResourceId = null,
  onDownloadResource,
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
    <AcademyPageShell className="max-w-5xl space-y-8 sm:space-y-10">
      <nav aria-label="Course navigation">
        <Link
          href={courseHref}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-400 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
        >
          <ArrowLeft size={14} />
          <span>All phases</span>
        </Link>
      </nav>

      <header className="mx-auto max-w-3xl space-y-4 px-1 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl border border-[#D4AF37]/45 bg-[#17212D]">
          <CoursePhaseIcon iconKey={phase.iconKey} className="size-9" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#38D4BC]">{course.title}</p>
        <h1 className="text-2xl font-bold leading-snug text-white">
          Phase {phase.phaseNumber}: {phase.title}
        </h1>
        <p className="text-sm leading-relaxed text-slate-400 sm:text-base">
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
            className="group overflow-hidden rounded-xl border border-[#263342] bg-[#17212D] shadow-sm open:border-[#D4AF37]/45"
            open={index === 0}
          >
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 bg-[#17212D] px-5 py-4 text-sm font-semibold text-white marker:hidden transition hover:bg-[#1A2634] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4AF37] group-open:border-l-2 group-open:border-l-[#D4AF37] sm:px-7">
              <span>Topic {index + 1}: {topic.title}</span>
              <ChevronDown
                aria-hidden="true"
                size={18}
                className="shrink-0 text-[#159B87] transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <div className="space-y-3 border-t border-[#263342] px-5 py-5 sm:px-7">
              <ResourceAccordion
                title="Videos"
                indicatorClassName="text-[#159B87]"
                icon={
                  <span className="grid size-6 place-items-center rounded-md bg-red-600 text-white">
                    <Play size={11} fill="currentColor" />
                  </span>
                }
              >
                {topic.videos.length > 0 ? (
                  <ul className="space-y-2">
                    {topic.videos.map((video, videoIndex) => {
                      const isWatched =
                        watchedVideoNumbersByTopic?.[index + 1]?.includes(videoIndex + 1) ?? false;

                      return (
                        <li key={`${topic.title}-${videoIndex}`}>
                          <Link
                            href={`/educational-videos/${courseSlug}/phases/${phase.phaseNumber}/topics/${index + 1}/videos/${videoIndex + 1}`}
                            className="inline-flex items-center gap-2 text-sm font-medium text-[#159B87] underline-offset-2 hover:underline"
                          >
                            <span
                              className={`grid size-6 place-items-center rounded-md ${
                                isWatched ? "bg-[#159B87]" : "bg-red-600"
                              } text-white`}
                            >
                              <Play size={11} fill="currentColor" />
                            </span>
                            {video.title}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border border-[#263342] bg-[#0B0F17] px-4 py-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#159B87] text-white">
                      <Play size={15} fill="currentColor" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-200">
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
                icon={<FileText size={16} className="text-[#D4AF37]" />}
              >
                {onDownloadResource && (resourcesByTopic?.[index + 1]?.length ?? 0) > 0 ? (
                  <ul className="space-y-2">
                    {resourcesByTopic?.[index + 1]?.map((resource) => {
                      const isDownloading = downloadingResourceId === resource.id;

                      return (
                        <li key={resource.id}>
                          <button
                            type="button"
                            disabled={isDownloading}
                            aria-busy={isDownloading}
                            onClick={() => onDownloadResource(resource)}
                            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-[#263342] bg-[#0B0F17] px-4 py-3 text-left text-sm text-slate-200 transition hover:border-[#D4AF37]/50 disabled:cursor-wait disabled:opacity-70"
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <FileText size={19} className="shrink-0 text-[#D4AF37]" />
                              <span className="truncate font-medium">
                                {resource.title || resource.originalFilename}
                              </span>
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#159B87]">
                              {isDownloading ? (
                                <Loader2 size={15} className="animate-spin" />
                              ) : (
                                <Download size={15} />
                              )}
                              {resource.fileFormat.toUpperCase()}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : topic.notesUrl.trim() ? (
                  resourceLink(topic.notesUrl, "Class notes")
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border border-[#263342] bg-[#0B0F17] px-4 py-3">
                    <FileText size={19} className="shrink-0 text-[#D4AF37]" />
                    <div>
                      <p className="text-sm font-medium text-slate-200">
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
    </AcademyPageShell>
  );
}
