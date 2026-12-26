import { Play } from "lucide-react";
import type { CourseVideoSource } from "./courseVideoSource";

interface CourseVideoPlayerFrameProps {
  source: CourseVideoSource | null;
  title: string;
}

export default function CourseVideoPlayerFrame({
  source,
  title,
}: CourseVideoPlayerFrameProps) {
  return (
    <div className="rounded-2xl border-4 border-[#D4AF37] bg-[#17212D] p-2 shadow-[0_0_18px_rgba(212,175,55,0.16)] sm:p-3">
      <div className="w-full">
        <div className="rounded-t-[14px] border-b border-[#263342] bg-[#0B0F17] px-3 py-3 text-sm font-semibold text-white">
          <span className="truncate">{title}</span>
        </div>
        <div className="aspect-video overflow-hidden rounded-b-[18px] bg-black">
          {source?.kind === "youtube" || source?.kind === "vimeo" ? (
            <iframe
              src={source.src}
              title={title}
              className="size-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : source?.kind === "file" ? (
            <video
              className="size-full"
              controls
              playsInline
              preload="metadata"
              aria-label={title}
            >
              <source src={source.src} />
              Your browser does not support embedded video playback.
            </video>
          ) : source?.kind === "external" ? (
            <div className="flex size-full flex-col items-center justify-center gap-3 px-5 text-center text-white">
              <Play size={32} className="text-[#D4AF37]" />
              <p className="text-sm text-slate-200">
                This video host does not support embedded playback.
              </p>
              <a
                href={source.src}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[#0B0F17] hover:bg-slate-100"
              >
                Open video in a new tab
              </a>
            </div>
          ) : (
            <div className="flex size-full items-center justify-center px-5 text-center text-sm text-slate-200">
              This video link is not valid. Please check the video URL.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
