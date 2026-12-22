import Link from "next/link";
import { ChevronRight } from "lucide-react";
import CoursePhaseIcon from "./CoursePhaseIcon";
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
      className="group block rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-[0_2px_10px_rgba(11,15,23,0.04)] transition-colors hover:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37] sm:px-8 sm:py-7 lg:min-h-[255px] lg:px-10"
    >
      <div className="grid items-center gap-4 lg:grid-cols-[150px_1px_minmax(0,1fr)_40px] lg:gap-8">
        <div className="mx-auto grid size-16 shrink-0 place-items-center rounded-full border-[3px] border-[#D4AF37]/75 bg-white lg:mx-0 lg:size-32">
          <CoursePhaseIcon iconKey={phase.iconKey} className="size-8 lg:size-16" />
        </div>
        <div aria-hidden="true" className="hidden h-36 border-l border-slate-300 lg:block" />
        <div className="min-w-0">
          <h2 className="text-lg font-medium leading-snug text-[#0B0F17] group-hover:text-[#9A7B16] sm:text-xl lg:text-[27px]">
            Phase {phase.phaseNumber}: {phase.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base lg:mt-6 lg:text-[21px]">
            {phase.shortDescription}
          </p>
        </div>
        <ChevronRight
          aria-hidden="true"
          size={30}
          className="mx-auto text-[#0B0F17] transition-transform group-hover:translate-x-1 lg:mx-0"
        />
      </div>
    </Link>
  );
}
