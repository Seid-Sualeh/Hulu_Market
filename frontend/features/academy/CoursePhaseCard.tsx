"use client";

import React, { useState } from "react";
import {
  ChevronRight,
  Code2,
  Globe,
  LayoutTemplate,
  Rocket,
  Server,
} from "lucide-react";
import type { PhaseIconKey, PreviewCoursePhase } from "./previewCourses";

const PHASE_ICON_COLORS: Record<PhaseIconKey, string> = {
  globe: "text-[#D4AF37]",
  code: "text-[#159B87]",
  layout: "text-[#159B87]",
  server: "text-[#3978A8]",
  rocket: "text-[#D4AF37]",
};

function PhaseIcon({ iconKey }: { iconKey: PhaseIconKey }) {
  const cls = `size-8 lg:size-16 ${PHASE_ICON_COLORS[iconKey]}`;
  switch (iconKey) {
    case "globe":
      return <Globe className={cls} />;
    case "code":
      return <Code2 className={cls} />;
    case "layout":
      return <LayoutTemplate className={cls} />;
    case "server":
      return <Server className={cls} />;
    case "rocket":
      return <Rocket className={cls} />;
  }
}

interface CoursePhaseCardProps {
  phase: PreviewCoursePhase;
  defaultExpanded?: boolean;
}

export default function CoursePhaseCard({
  phase,
  defaultExpanded = false,
}: CoursePhaseCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const topicsId = `phase-topics-${phase.phaseNumber}`;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-[0_2px_10px_rgba(11,15,23,0.04)] transition-colors hover:border-[#D4AF37] sm:px-8 sm:py-7 lg:min-h-[255px] lg:px-10">
      <div className="grid items-center gap-4 lg:grid-cols-[150px_1px_minmax(0,1fr)_40px] lg:gap-8">
        <div className="mx-auto grid size-16 shrink-0 place-items-center rounded-full border-[3px] border-[#D4AF37]/75 bg-white lg:mx-0 lg:size-32">
          <PhaseIcon iconKey={phase.iconKey} />
        </div>
        <div aria-hidden="true" className="hidden h-36 border-l border-slate-300 lg:block" />
        <div className="min-w-0">
          <h2 className="text-lg font-medium leading-snug text-[#0B0F17] sm:text-xl lg:text-[27px]">
            Phase {phase.phaseNumber}: {phase.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base lg:mt-6 lg:text-[21px]">
            {phase.shortDescription}
          </p>
        </div>
        <button
          type="button"
          aria-label={`${expanded ? "Hide" : "View"} topics for Phase ${phase.phaseNumber}`}
          aria-expanded={expanded}
          aria-controls={topicsId}
          onClick={() => setExpanded((previous) => !previous)}
          className="mx-auto flex size-10 items-center justify-center rounded-full text-[#0B0F17] transition hover:bg-[#D4AF37]/10 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] lg:mx-0"
        >
          <ChevronRight
            size={30}
            className={`transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
          />
        </button>
      </div>

      <div
        id={topicsId}
        hidden={!expanded}
        className="mt-3 border-t border-slate-100 pt-4"
      >
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          Phase {phase.phaseNumber} topics
        </p>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {phase.topics.map((topic, idx) => (
            <li
              key={topic}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#0B0F17]"
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#159B87]/15 text-[10px] font-bold text-[#159B87]">
                {idx + 1}
              </span>
              <span>{topic}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
