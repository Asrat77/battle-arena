"use client";

// Building blocks for the player shell: wordmark, points pill, the grouped
// nav rows (phone More sheet) and the phone tab bar. The desktop dock is Dock.tsx.

import Link from "next/link";
import { GearIcon } from "@/components/settings/GearIcon";
import { Avatar3D } from "@/components/ui/Avatar3D";
import { Icon3D } from "@/components/ui/Icon3D";
import { useSession } from "@/lib/session";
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

function Count({ n }: { n: number }) {
  return (
    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-accent/15 px-1.5 font-mono text-[11px] font-bold text-accent">
      {n}
    </span>
  );
}

/** One sidebar/drawer row: icon, label and an optional live count. */
export function NavRow({
  item,
  pathname,
  online,
  onClick,
}: {
  item: NavItem;
  pathname: string;
  online: number;
  onClick?(): void;
}) {
  const on = isActive(pathname, item.href);
  const n = item.count === "friends" ? online : 0;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={on ? "page" : undefined}
      aria-label={n ? `${item.label}, ${n} online` : undefined}
      className={`group flex h-11 items-center gap-3 rounded-[13px] px-2.5 text-[15px] font-semibold transition-colors ${
        on ? "bg-sf-2 text-ink" : "text-ink-2 hover:bg-sf-2/60 hover:text-ink"
      }`}
    >
      <Icon3D
        name={item.icon}
        size={26}
        className={on ? "" : "opacity-75 grayscale-[.9] group-hover:opacity-100 group-hover:grayscale-0"}
      />
      {item.label}
      {n > 0 && <Count n={n} />}
    </Link>
  );
}

export function SettingsRow({ pathname, onClick }: { pathname: string; onClick?(): void }) {
  const on = pathname.startsWith("/settings");
  return (
    <Link
      href="/settings"
      onClick={onClick}
      aria-current={on ? "page" : undefined}
      className={`flex h-11 items-center gap-3 rounded-[13px] px-2.5 text-[15px] font-semibold transition-colors ${
        on ? "bg-sf-2 text-ink" : "text-ink-2 hover:bg-sf-2/60 hover:text-ink"
      }`}
    >
      <span className="flex h-[26px] w-[26px] items-center justify-center">
        <GearIcon />
      </span>
      Settings
    </Link>
  );
}

/** Phone tab bar: every tab labelled, an optional trailing button (More, avatar). */
export function TabBar({
  items,
  pathname,
  online,
  trailing,
}: {
  items: NavItem[];
  pathname: string;
  online: number;
  trailing?: React.ReactNode;
}) {
  return (
    <nav
      aria-label="Main"
      className="glass fixed inset-x-2 bottom-2 z-30 mx-auto flex h-[68px] max-w-[480px] items-stretch rounded-[22px] px-1 md:hidden"
    >
      {items.map((it) => {
        const on = isActive(pathname, it.href);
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
      {trailing}
    </nav>
  );
}

/** A tab-bar button that opens something (More, account) instead of navigating. */
export function TabButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-ink" : "text-ink-3"}`}
    >
      <span className={`flex h-8 w-12 items-center justify-center rounded-full ${active ? "bg-sf-2" : ""}`}>{children}</span>
      {label}
    </button>
  );
}

/** Who is signed in, with points: top of the phone More sheet. */
export function AccountCard({ points, onClick }: { points: number | null; onClick?(): void }) {
  const { profile } = useSession();
  if (!profile) return null;
  return (
    <Link href="/profile" onClick={onClick} className="flex items-center gap-3 rounded-[18px] bg-sf-2 p-2.5 pr-3.5">
      <Avatar3D id={profile.id} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{profile.name}</span>
        {profile.username && <span className="block truncate text-xs text-ink-3">@{profile.username}</span>}
      </span>
      <span className="inline-flex items-center gap-1 font-mono text-sm font-semibold tabular-nums">
        <Icon3D name="token" size={22} />
        {points ?? "–"}
      </span>
    </Link>
  );
}

export function MoreIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="5.5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="18.5" cy="12" r="2" />
    </svg>
  );
}
