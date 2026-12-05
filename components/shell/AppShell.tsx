"use client";

// The app chrome. Desktop (md+): no top bar; a small floating dock on the
// left edge holds every destination (see Dock.tsx), with the home mark in the
// top-left corner and the account menu in the bottom-left. Phone: a slim top
// bar (wordmark, points, inbox) and a labelled tab bar: Play, Compete,
// Friends, Wallet and Me. Signed out, only the wordmark shows.

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { InboxBell } from "@/components/inbox/InboxBell";
import { InboxProvider } from "@/components/inbox/InboxProvider";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useFriends } from "@/lib/useFriends";
import { ConnectionBanner } from "./ConnectionBanner";
import { Dock } from "./Dock";
import { BARE_ON_MOBILE, hasDock, PHONE_TABS } from "./nav";
import { PointsPill, TabBar, Wordmark } from "./NavParts";

const BAR = "border-white/[.07] bg-bg/80 backdrop-blur-[18px] [.light_&]:border-black/[.08]";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  // The admin console brings its own shell: no player header, dock, banners or inbox.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <>{children}</>;
  return <PlayerShell pathname={pathname}>{children}</PlayerShell>;
}

function PlayerShell({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const { profile } = useSession();
  const { points, online } = useShellCounts();
  const bareMobile = BARE_ON_MOBILE.some((p) => pathname.startsWith(p));
  const tabs = Boolean(profile) && hasDock(pathname);

  return (
    <InboxProvider>
      <ConnectionBanner />
      {/* Signed in, desktop has no top bar: --topbar tells full-height screens how much to leave. */}
      <div className={profile ? "md:pl-[76px] md:[--topbar:0px]" : ""}>
        <header className={`sticky top-0 z-30 border-b ${BAR} ${bareMobile ? "hidden md:block" : ""} ${profile ? "md:hidden" : ""}`}>
          <div className="mx-auto flex min-h-[60px] max-w-[1280px] items-center gap-2 px-3 pl-4 md:min-h-[68px] md:px-6 2xl:max-w-[1440px]">
            <Wordmark />
            {profile && (
              <div className="ml-auto flex items-center gap-2">
                <PointsPill points={points} />
                <InboxBell />
              </div>
            )}
          </div>
        </header>
        <main className={`mx-auto w-full max-w-[1280px] px-4 pt-6 md:px-6 md:pb-12 2xl:max-w-[1440px] ${tabs ? "pb-28" : "pb-8"}`}>{children}</main>
      </div>

      {profile && <Dock pathname={pathname} online={online} points={points} />}

      {tabs && <TabBar items={PHONE_TABS} pathname={pathname} online={online} />}
    </InboxProvider>
  );
}

/** Points for the pill and friends online for the counts, kept live over the socket. */
function useShellCounts() {
  const { profile, socket } = useSession();
  const [points, setPoints] = useState<number | null>(null);
  const online = (useFriends() ?? []).filter((f) => f.status !== "offline").length;

  useEffect(() => {
    if (!profile) {
      setPoints(null);
      return;
    }
    let live = true;
    const load = () =>
      api
        .rewards(profile.id)
        .then((r) => live && setPoints(r.points))
        .catch(() => {});
    load();
    const onNotify = (n: { kind?: string }) => n?.kind === "points" && load();
    socket?.on("notify", onNotify);
    return () => {
      live = false;
      socket?.off("notify", onNotify);
    };
  }, [profile, socket]);

  return { points, online };
}
