import React from "react";
import {
  BookOpenCheck,
  Briefcase,
  Calculator,
  Code2,
  Database,
  Globe,
  GraduationCap,
  HeartPulse,
  Laptop,
  Languages,
  Layers,
  Palette,
  Smartphone,
} from "lucide-react";
import type { CourseArtworkVariant } from "./previewCourses";

const VARIANT_STYLES: Record<
  CourseArtworkVariant,
  { bg: string; ring: string; accent: string }
> = {
  web: {
    bg: "from-[#0B0F17] via-[#121E2E] to-[#159B87]/35",
    ring: "border-[#159B87]/40 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  fullstack: {
    bg: "from-[#0B0F17] via-[#181D2B] to-[#D4AF37]/30",
    ring: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  mobile: {
    bg: "from-[#0B0F17] via-[#111C2D] to-[#159B87]/30",
    ring: "border-[#159B87]/40 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  design: {
    bg: "from-[#0B0F17] via-[#1E1A2B] to-[#D4AF37]/30",
    ring: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  programming: {
    bg: "from-[#0B0F17] via-[#131D2D] to-[#D4AF37]/25",
    ring: "border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  database: {
    bg: "from-[#0B0F17] via-[#102026] to-[#159B87]/35",
    ring: "border-[#159B87]/45 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  language: {
    bg: "from-[#0B0F17] via-[#15202E] to-[#159B87]/30",
    ring: "border-[#159B87]/40 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  math: {
    bg: "from-[#0B0F17] via-[#161B2C] to-[#D4AF37]/25",
    ring: "border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  digital: {
    bg: "from-[#0B0F17] via-[#12202A] to-[#159B87]/30",
    ring: "border-[#159B87]/40 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  business: {
    bg: "from-[#0B0F17] via-[#1E1B16] to-[#D4AF37]/35",
    ring: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  academic: {
    bg: "from-[#0B0F17] via-[#131C2B] to-[#D4AF37]/30",
    ring: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
  health: {
    bg: "from-[#0B0F17] via-[#0F2323] to-[#159B87]/40",
    ring: "border-[#159B87]/45 bg-[#159B87]/15 text-[#38D4BC]",
    accent: "#159B87",
  },
  islamic: {
    bg: "from-[#0B0F17] via-[#191B18] to-[#D4AF37]/30",
    ring: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#D4AF37]",
    accent: "#D4AF37",
  },
};

function VariantIcon({ variant }: { variant: CourseArtworkVariant }) {
  const cls = "size-7";
  switch (variant) {
    case "web":
      return <Globe className={cls} />;
    case "fullstack":
      return <Layers className={cls} />;
    case "mobile":
      return <Smartphone className={cls} />;
    case "design":
      return <Palette className={cls} />;
    case "programming":
      return <Code2 className={cls} />;
    case "database":
      return <Database className={cls} />;
    case "language":
      return <Languages className={cls} />;
    case "math":
      return <Calculator className={cls} />;
    case "digital":
      return <Laptop className={cls} />;
    case "business":
      return <Briefcase className={cls} />;
    case "academic":
      return <GraduationCap className={cls} />;
    case "health":
      return <HeartPulse className={cls} />;
    case "islamic":
      return <BookOpenCheck className={cls} />;
  }
}

export default function CourseArtwork({
  variant,
}: {
  variant: CourseArtworkVariant;
}) {
  const style = VARIANT_STYLES[variant];

  return (
    <div
      className={`relative h-36 w-full overflow-hidden bg-gradient-to-br ${style.bg} flex items-center justify-center`}
      aria-hidden="true"
    >
      {/* Subtle geometric grid */}
      <svg
        className="absolute inset-0 h-full w-full opacity-15"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={`grid-${variant}`}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke={style.accent}
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#grid-${variant})`} />
      </svg>

      {/* Centered Hulu Market Academy Emblem */}
      <div
        className={`relative z-10 grid size-16 place-items-center rounded-2xl border shadow-lg backdrop-blur-sm transition-transform duration-200 group-hover:scale-105 ${style.ring}`}
      >
        <VariantIcon variant={variant} />
      </div>
    </div>
  );
}
