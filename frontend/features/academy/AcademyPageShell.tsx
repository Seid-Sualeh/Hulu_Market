import type { ReactNode } from "react";

export default function AcademyPageShell({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto w-full max-w-6xl rounded-3xl border border-[#263342]/70 bg-[#111923] px-4 py-5 pb-20 text-slate-100 shadow-[0_20px_60px_rgba(3,7,18,0.28)] sm:px-6 sm:py-7 lg:px-8 ${className}`}
    >
      {children}
    </div>
  );
}
