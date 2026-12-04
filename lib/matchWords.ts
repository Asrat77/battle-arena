// How lists and feeds word a finished match for one player: "Won vs Abebe" in 2-player matches,
// "3rd with Abebe, Sara, Hana" when more than two seats played. Pure, so it is tested in Node.

import type { Outcome } from "@/engine/types";

export const ordinal = (n: number) => ["1st", "2nd", "3rd", "4th"][n - 1] ?? `${n}th`;

interface Played {
  players: readonly string[];
  outcome: Outcome;
}

/** The other players in a match, in seat order. */
export const othersOf = (m: Played, me: string): string[] => m.players.filter((p) => p !== me);

/** "Won" / "Lost" / "Draw" for 2 seats; "1st" … "4th" when the match recorded placings. */
export function resultLabel(m: Played, me: string): string {
  const place = m.outcome.placings?.indexOf(m.players.indexOf(me) as 0 | 1 | 2 | 3) ?? -1;
  if (place >= 0) return ordinal(place + 1);
  if (m.outcome.draw) return "Draw";
  return m.outcome.winner === m.players.indexOf(me) ? "Won" : "Lost";
}

/** "vs Abebe" or "with Abebe, Sara and Hana". */
export function versusText(m: Played, me: string, nameOf: (id: string) => string): string {
  const others = othersOf(m, me).map(nameOf);
  if (m.players.length <= 2) return `vs ${others[0] ?? "…"}`;
  return `with ${others.length > 1 ? `${others.slice(0, -1).join(", ")} and ${others[others.length - 1]}` : (others[0] ?? "…")}`;
}
