"use client";

// Desktop navigation: a small floating dock, vertically centred on the left
// edge, like the macOS Dock placed on the side. Icons grow as the pointer
// nears them (not with reduced motion), each shows its name in a tip on hover
// or keyboard focus, and a dot marks the current page. Hairlines split the
// groups (Play · Community · You), and Inbox and Settings close it like the
// Dock's own end. The corners carry the rest: home mark top-left, account
// bottom-left.

import Link from "next/link";
import { useRef, useState } from "react";
import { GearIcon } from "@/components/settings/GearIcon";
import { InboxBell } from "@/components/inbox/InboxBell";
import { Icon3D } from "@/components/ui/Icon3D";
import { AccountMenu } from "./AccountMenu";
import { isActive, NAV_GROUPS } from "./nav";

const BASE = 44;
const GROW = 0.5;
const REACH = 120;

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 z-10 -translate-y-1/2 whitespace-nowrap rounded-[10px] bg-sf-3 px-2.5 py-1 text-[13px] font-semibold text-ink opacity-0 shadow-float ring-1 ring-ink/10 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
      {children}
    </span>
  );
}

export function Dock({ pathname, online, points }: { pathname: string; online: number; points: number | null }) {
  const list = useRef<HTMLDivElement>(null);
  // Resting centres of the tiles, measured when the pointer comes in, so the
  // growth follows the pointer without feeding back on itself.
  const rest = useRef<number[]>([]);
  const [y, setY] = useState<number | null>(null);

  const measure = () => {
    const tiles = list.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? [];
    rest.current = Array.from(tiles, (t) => {
      const r = t.getBoundingClientRect();
      return r.top + r.height / 2;
    });
  };
  const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const size = (i: number) => {
    const c = rest.current[i];
    if (y === null || c === undefined) return BASE;
    const d = Math.min(Math.abs(y - c) / REACH, 1);
    return Math.round(BASE * (1 + GROW * Math.cos((d * Math.PI) / 2)));
  };

  let i = -1;
  return (
    <>
      <Link
        href="/"
        aria-label="Battle Arena home"
        className="group fixed left-[22px] top-5 z-30 hidden h-11 w-11 items-center justify-center rounded-[14px] transition-transform hover:scale-110 md:flex"
      >
        <Icon3D name="swords" size={32} />
        <Tip>Battle Arena</Tip>
      </Link>

      <div
        ref={list}
        onMouseEnter={(e) => {
          if (still()) return;
          measure();
          setY(e.clientY);
        }}
        onMouseMove={(e) => y !== null && setY(e.clientY)}
        onMouseLeave={() => setY(null)}
        className="glass fixed left-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-start gap-1 rounded-[22px] p-1.5 shadow-float md:flex"
      >
        <nav aria-label="Main" className="flex flex-col items-start gap-1">
          {NAV_GROUPS.map((g, gi) => (
            <div key={g.title} className="flex flex-col items-start gap-1">
              {gi > 0 && <span aria-hidden className="mx-2 my-1 h-px w-8 self-center bg-ink/15" />}
              {g.items.map((it) => {
                const s = size(++i);
                const on = isActive(pathname, it.href);
                const n = it.count === "friends" ? online : 0;
                return (
                  <Link
                    key={it.href}
                    href={it.href}
                    data-tile
                    aria-current={on ? "page" : undefined}
                    aria-label={n ? `${it.label}, ${n} online` : it.label}
                    className={`group relative flex flex-none items-center justify-center rounded-[14px] transition-[width,height,background-color] duration-150 ease-out ${
                      on ? "bg-sf-2" : "hover:bg-sf-2/60"
                    }`}
                    style={{ width: s, height: s }}
                  >
                    <Icon3D name={it.icon} size={32} style={{ width: s * 0.72, height: s * 0.72 }} />
                    {on && <span aria-hidden className="absolute -left-[5px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-ink" />}
                    {n > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-[9px] bg-accent px-1 font-mono text-[10px] font-bold text-accent-ink shadow-[0_0_0_2px_rgb(var(--sf))]">
                        {n}
                      </span>
                    )}
                    <Tip>{it.label}</Tip>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <span aria-hidden className="mx-2 my-1 h-px w-8 self-center bg-ink/15" />
        <div data-tile className="group relative">
          <InboxBell dock={{ size: size(++i) }} />
          <Tip>Notifications</Tip>
        </div>
        {(() => {
          const s = size(++i);
          const on = pathname.startsWith("/settings");
          return (
            <Link
              href="/settings"
              data-tile
              aria-label="Settings"
              aria-current={on ? "page" : undefined}
              className={`group relative flex flex-none items-center justify-center rounded-[14px] text-ink-2 transition-[width,height,background-color] duration-150 ease-out hover:text-ink ${
                on ? "bg-sf-2 text-ink" : "hover:bg-sf-2/60"
              }`}
              style={{ width: s, height: s }}
            >
              <GearIcon size={Math.round(s * 0.52)} />
              {on && <span aria-hidden className="absolute -left-[5px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-ink" />}
              <Tip>Settings</Tip>
            </Link>
          );
        })()}
      </div>

      <div className="fixed bottom-5 left-[22px] z-30 hidden md:block">
        <AccountMenu points={points} />
      </div>
    </>
  );
}
