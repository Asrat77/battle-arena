"use client";

// Phone shell pieces: wordmark, points pill and the labelled tab bar. The
// desktop dock is Dock.tsx.

import Link from "next/link";
import { Icon3D } from "@/components/ui/Icon3D";
import { isActive, type NavItem } from "./nav";

export function Wordmark() {
  return (
    <Link
      href="/"
      className="flex flex-none items-center gap-2 whitespace-nowrap text-[18px] font-semibold tracking-[-.04em] md:text-[19px]"
    >
      <Icon3D name="swords" size={28} />
      Battle Arena
    </Link>
  );
}

export function PointsPill({ points }: { points: number | null }) {
  return (
    <Link
      href="/profile"
      aria-label={points === null ? "Points" : `${points} points`}
      className="inline-flex h-[38px] flex-none items-center gap-1.5 rounded-chip bg-sf pl-1.5 pr-3 font-mono text-sm font-semibold tabular-nums transition-colors md:bg-sf-2 md:hover:bg-sf-3"
    >
      <Icon3D name="token" size={26} />
      {points ?? "–"}
    </Link>
  );
}

/** Phone tab bar: every tab labelled. */
export function TabBar({
  items,
  pathname,
  online,
}: {
  items: NavItem[];
  pathname: string;
  online: number;
}) {
  return (
    <nav
      aria-label="Main"
      className="glass fixed inset-x-2 bottom-2 z-30 mx-auto flex h-[68px] max-w-[480px] items-stretch rounded-[22px] px-1 md:hidden"
    >
      {items.map((it) => {
        const on = isActive(pathname, it);
        const n = it.count === "friends" ? online : 0;
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={on ? "page" : undefined}
            aria-label={n ? `${it.label}, ${n} online` : it.label}
            className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              on ? "text-ink" : "text-ink-3"
            }`}
          >
            <span className={`flex h-8 w-12 items-center justify-center rounded-full ${on ? "bg-sf-2" : ""}`}>
              <Icon3D name={it.icon} size={26} className={on ? "" : "opacity-70 grayscale-[.9]"} />
            </span>
            <span className="max-w-full truncate">{it.short}</span>
            {n > 0 && (
              <span className="absolute left-[calc(50%+8px)] top-1.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-[8px] bg-accent px-1 font-mono text-[9.5px] font-bold text-accent-ink">
                {n}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
