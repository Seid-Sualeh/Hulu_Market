import Link from "next/link";
import { MessageSquare, PhoneCall, Send } from "lucide-react";

export default function HelpSupportCta() {
  return (
    <section
      aria-labelledby="help-support-heading"
      className="rounded-3xl border border-[#D4AF37]/25 bg-gradient-to-br from-[#151c29] via-[#101520] to-[#0b0f17] p-6 sm:p-8 shadow-xl"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
            Need More Assistance?
          </p>
          <h2 id="help-support-heading" className="text-xl sm:text-2xl font-extrabold text-white">
            Contact Hulu Market Support
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Can&apos;t find the answer you need or have an active order question? Message our support administrators directly inside Inbox or reach us on our official support channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/inbox?tab=support"
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-[#D4AF37]/20 hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] transition"
          >
            <MessageSquare className="size-4" aria-hidden="true" />
            <span>Open Admin Support</span>
          </Link>

          <a
            href="https://t.me/seid6363"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition"
          >
            <Send className="size-3.5" aria-hidden="true" />
            <span>Telegram Support</span>
          </a>

          <a
            href="tel:+251929075365"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 transition"
          >
            <PhoneCall className="size-3.5" aria-hidden="true" />
            <span>+251 929 075 365</span>
          </a>
        </div>
      </div>
    </section>
  );
}
