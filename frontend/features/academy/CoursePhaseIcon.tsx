import {
  Code2,
  Globe,
  LayoutTemplate,
  Rocket,
  Server,
} from "lucide-react";
import type { PhaseIconKey } from "./previewCourses";

const ICON_COLORS: Record<PhaseIconKey, string> = {
  globe: "text-[#D4AF37]",
  code: "text-[#159B87]",
  layout: "text-[#159B87]",
  server: "text-[#159B87]",
  rocket: "text-[#D4AF37]",
};

export default function CoursePhaseIcon({
  iconKey,
  className = "size-8",
}: {
  iconKey: PhaseIconKey;
  className?: string;
}) {
  const iconClassName = `${className} ${ICON_COLORS[iconKey]}`;

  switch (iconKey) {
    case "globe":
      return <Globe className={iconClassName} />;
    case "code":
      return <Code2 className={iconClassName} />;
    case "layout":
      return <LayoutTemplate className={iconClassName} />;
    case "server":
      return <Server className={iconClassName} />;
    case "rocket":
      return <Rocket className={iconClassName} />;
  }
}
