import type { Icon3DName } from "@/components/ui/Icon3D";

export interface NavItem {
  href: string;
  /** Dock tip and accessible name. */
  label: string;
  /** Phone tab bar label. */
  short: string;
  icon: Icon3DName;
  /** Live count drawn beside the item. */
  count?: "friends";
  /** Other paths that light this item up (a section with several pages). */
  also?: string[];
}

export const PLAY: NavItem = { href: "/", label: "Play", short: "Play", icon: "controller" };
/** Tournaments, Leaderboard and Friends, one section with tabs (SectionTabs). */
export const COMMUNITY: NavItem = {
  href: "/tournaments",
  label: "Community",
  short: "Community",
  icon: "people",
  count: "friends",
  also: ["/t", "/leaderboard", "/friends"],
};
export const WALLET: NavItem = { href: "/wallet", label: "Wallet", short: "Wallet", icon: "wallet" };
/**
 * Phone only: on desktop the avatar in the bottom-left corner opens profile,
 * settings and the match ledger. On phones the profile links to those two.
 */
export const ME: NavItem = { href: "/profile", label: "Profile", short: "Me", icon: "idcard", also: ["/settings", "/ledger"] };

export const DOCK: NavItem[] = [PLAY, COMMUNITY, WALLET];
export const PHONE_TABS: NavItem[] = [...DOCK, ME];

function under(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function isActive(pathname: string, item: NavItem): boolean {
  return under(pathname, item.href) || (item.also ?? []).some((p) => under(pathname, p));
}

/** Screens that get the phone tab bar (a single tournament keeps the full screen, as before). */
export function hasDock(pathname: string): boolean {
  return PHONE_TABS.some((t) => isActive(pathname, t)) && !pathname.startsWith("/t/");
}

/**
 * Full-screen flows that draw their own header on mobile (MatchFrame, replay,
 * room, queue). Add a prefix here once its screen ships its own header.
 */
export const BARE_ON_MOBILE: string[] = ["/match", "/queue", "/replay", "/r/"];
