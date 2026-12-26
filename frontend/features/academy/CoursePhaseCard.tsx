import Link from "next/link";
import { ChevronRight } from "lucide-react";
import CoursePhaseIcon from "./CoursePhaseIcon";
import { resolveImageUrl } from "@/lib/api";
import type { PreviewCoursePhase } from "./previewCourses";

interface CoursePhaseCardProps {
  phase: PreviewCoursePhase;
  href: string;
}

export default function CoursePhaseCard({ phase, href }: CoursePhaseCardProps) {
  return (
    <Link
      href={href}
      aria-label={`Open topics for Phase ${phase.phaseNumber}: ${phase.title}`}
      className="group block rounded-2xl border border-[#263342] bg-[#17212D] px-5 py-5 shadow-[0_8px_24px_rgba(3,7,18,0.16)] transition-all hover:-translate-y-0.5 hover:border-[#D4AF37]/70 hover:bg-[#1A2634] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] sm:px-7 sm:py-6 lg:min-h-[210px] lg:px-8"
    >
      <div className="grid items-center gap-4 lg:grid-cols-[150px_1px_minmax(0,1fr)_40px] lg:gap-8">
        <div className="mx-auto grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#D4AF37]/45 bg-[#0B0F17] lg:mx-0 lg:size-28">
          {phase.coverImageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={resolveImageUrl(phase.coverImageUrl)}
              alt={`Phase ${phase.phaseNumber}: ${phase.title}`}
              className="size-full object-cover"
            />
          ) : (
            <CoursePhaseIcon iconKey={phase.iconKey} className="size-8 lg:size-14" />
          )}
        </div>
        <div aria-hidden="true" className="hidden h-32 border-l border-[#263342] lg:block" />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-snug text-white transition-colors group-hover:text-[#D4AF37] sm:text-xl lg:text-2xl">
            Phase {phase.phaseNumber}: {phase.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base lg:mt-5">
            {phase.shortDescription}
          </p>
        </div>
        <ChevronRight
          aria-hidden="true"
          size={30}
          className="mx-auto text-[#159B87] transition-transform group-hover:translate-x-1 lg:mx-0"
        />
      </div>
    </Link>
  );
}
