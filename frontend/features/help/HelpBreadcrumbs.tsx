import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export default function HelpBreadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
      <Link
        href="/help"
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:text-[#D4AF37] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition"
      >
        <Home className="size-3.5" aria-hidden="true" />
        <span>Help Center</span>
      </Link>

      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            <ChevronRight className="size-3.5 text-slate-600" aria-hidden="true" />
            {item.href && !isLast ? (
              <Link
                href={item.href}
                className="rounded-md px-1.5 py-1 hover:text-[#D4AF37] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition"
              >
                {item.label}
              </Link>
            ) : (
              <span className="px-1.5 py-1 font-semibold text-slate-200" aria-current={isLast ? "page" : undefined}>
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
