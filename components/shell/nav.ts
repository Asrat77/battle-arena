import type { Icon3DName } from "@/components/ui/Icon3D";

export interface NavItem {
  href: string;
  /** Sidebar, drawer and menu label. */
  label: string;
  /** Phone tab bar label, where the full one would not fit. */
  short: string;
  icon: Icon3DName;
  /** Live count drawn beside the item. */
  count?: "friends";
}

export const PLAY: NavItem = { href: "/", label: "Play", short: "Play", icon: "controller" };
export const TOURNAMENTS: NavItem = { href: "/tournaments", label: "Tournaments", short: "Tourneys", icon: "trophy" };
export const LEDGER: NavItem = { href: "/ledger", label: "Match ledger", short: "Ledger", icon: "blockchain" };
export const LEADERBOARD: NavItem = { href: "/leaderboard", label: "Leaderboard", short: "Ranks", icon: "podium" };
export const FRIENDS: NavItem = { href: "/friends", label: "Friends", short: "Friends", icon: "handshake", count: "friends" };
export const WALLET: NavItem = { href: "/wallet", label: "Wallet", short: "Wallet", icon: "vault" };
export const PROFILE: NavItem = { href: "/profile", label: "Profile", short: "Me", icon: "idcard" };

/** Every player destination, grouped the way the sidebar and drawer show them. */
export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Play", items: [PLAY, TOURNAMENTS, LEDGER] },
  { title: "Community", items: [LEADERBOARD, FRIENDS] },
  { title: "You", items: [WALLET, PROFILE] },
];

export const ALL_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function activeItem(pathname: string): NavItem | undefined {
  return ALL_ITEMS.find((t) => isActive(pathname, t.href));
}

/** Screens that get the phone tab bar: every nav destination plus settings. */
export function hasDock(pathname: string): boolean {
  return Boolean(activeItem(pathname)) || pathname.startsWith("/settings");
}

/**
 * Full-screen flows that draw their own header on mobile (MatchFrame, replay,
 * room, queue). Add a prefix here once its screen ships its own header.
 */
export const BARE_ON_MOBILE: string[] = ["/match", "/queue", "/replay", "/r/"];
