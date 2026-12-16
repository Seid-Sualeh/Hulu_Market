import {
  ArrowLeftRight,
  BookOpen,
  Compass,
  HelpCircle,
  Lock,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Store,
  Wallet,
} from "lucide-react";

const ICON_MAP = {
  Compass,
  ShoppingBag,
  Store,
  ArrowLeftRight,
  Wallet,
  ShieldCheck,
  BookOpen,
  Lock,
  Scale,
} as const;

export default function HelpCategoryIcon({
  name,
  className = "size-5 text-[#D4AF37]",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name as keyof typeof ICON_MAP] || HelpCircle;
  return <Icon className={className} aria-hidden="true" />;
}
