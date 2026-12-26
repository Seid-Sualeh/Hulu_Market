import Link from "next/link";
import { ChevronDown, Play } from "lucide-react";

interface CourseVideoListItem {
  title: string;
  videoNumber?: number;
  isWatched?: boolean;
}

interface CourseVideoListProps {
  courseSlug: string;
  phaseNumber: number;
  topicNumber: number;
  videoNumber: number;
  videos: ReadonlyArray<CourseVideoListItem>;
}

export default function CourseVideoList({
  courseSlug,
  phaseNumber,
  topicNumber,
  videoNumber,
  videos,
}: CourseVideoListProps) {
  const topicHref = `/educational-videos/${courseSlug}/phases/${phaseNumber}/topics/${topicNumber}`;

  return (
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
        {videos.map((video, videoIndex) => {
          const currentVideoNumber = video.videoNumber ?? videoIndex + 1;
          const isCurrentVideo = currentVideoNumber === videoNumber;

          return (
            <li key={`${video.title}-${videoIndex}`}>
              <Link
                href={`${topicHref}/videos/${currentVideoNumber}`}
                aria-current={isCurrentVideo ? "page" : undefined}
                className={`flex min-h-12 items-center justify-between gap-3 py-3 text-sm transition ${
                  isCurrentVideo
                    ? "font-semibold text-[#D4AF37]"
                    : "text-slate-300 hover:text-[#38D4BC]"
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-3">
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded ${
                      isCurrentVideo
                        ? "bg-[#D4AF37] text-[#0B0F17]"
                        : "bg-[#159B87] text-white"
                    }`}
                  >
                    <Play size={11} fill="currentColor" />
                  </span>
                  <span className="truncate">{video.title}</span>
                </span>
                {typeof video.isWatched === "boolean" && (
                  <span
                    className={`shrink-0 text-xs font-semibold ${
                      video.isWatched ? "text-[#38D4BC]" : "text-slate-400"
                    }`}
                  >
                    {video.isWatched ? "Watched" : "Unwatched"}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
