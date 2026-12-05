"use client";

// The Compete section's own tabs: Tournaments, Leaderboard and the match
// Ledger share one dock icon, and this strip at the top of each page moves
// between them. Each page keeps its own URL, so old links still work.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon3D, type Icon3DName } from "@/components/ui/Icon3D";

const COMPETE: { href: string; label: string; icon: Icon3DName }[] = [
  { href: "/tournaments", label: "Tournaments", icon: "trophy" },
  { href: "/leaderboard", label: "Leaderboard", icon: "podium" },
  { href: "/ledger", label: "Ledger", icon: "blockchain" },
];

export function CompeteTabs() {
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label="Compete" className="grid grid-cols-3 gap-1 rounded-2xl bg-sf-2 p-1 sm:flex sm:w-fit">
      {COMPETE.map((t) => {
        const on = pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`flex h-10 min-w-0 items-center justify-center gap-2 rounded-xl px-2 text-[14.5px] font-semibold transition-colors sm:pl-2.5 sm:pr-4 ${
              on ? "bg-bg text-ink shadow-[0_1px_2px_rgb(0_0_0/.25)]" : "text-ink-2 hover:text-ink"
            }`}
          >
            <Icon3D name={t.icon} size={24} className="hidden sm:block" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
