import {
  BookOpen,
  CarFront,
  GraduationCap,
  Home,
  Monitor,
  Users,
} from "lucide-react";
import type { MarketplaceCategoryInfo } from "@/lib/constants";

export default function CategoryIcon({
  name,
}: {
  name: MarketplaceCategoryInfo["iconName"];
}) {
  const className = "size-5 text-[#D4AF37]";
  switch (name) {
    case "users":
      return <Users className={className} />;
    case "book":
      return <BookOpen className={className} />;
    case "monitor":
      return <Monitor className={className} />;
    case "car":
      return <CarFront className={className} />;
    case "home":
      return <Home className={className} />;
    case "graduation":
      return <GraduationCap className={className} />;
  }
}
