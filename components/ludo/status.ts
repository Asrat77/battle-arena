// Plain words for the Ludo status line, kept apart from the board so they can be tested in Node.

import { HOME, TURN_MS, YARD, type LudoLast, type LudoView } from "@/engine/games/ludo";
import type { Seat, Viewer } from "@/engine/types";

export { TURN_MS };

/** How many of a seat's pawns are home. */
export const homeCount = (view: LudoView, seat: Seat) => view.tokens[seat].filter((p) => p === HOME).length;

/** The newest roll, told from the viewer's side. Null before the first roll. */
export function lastWords(last: LudoLast | null, seat: Viewer, names: [string, string]): string | null {
  if (!last) return null;
  const who = last.seat === seat ? "You" : names[last.seat as Seat];
  const rolled = last.die === 6 ? "rolled a 6" : `rolled ${last.die}`;
  if (last.skipped === "three-sixes") return `${who} rolled a third 6 · turn lost`;
  if (last.skipped === "no-move") return `${who} ${rolled} · no move`;
  if (last.captured) return `${who} ${rolled} and sent ${last.captured === 1 ? "a pawn" : "two pawns"} back to the yard`;
  if (last.to === HOME) return `${who} ${rolled} and got a pawn home`;
  if (last.from === YARD) return `${who} ${rolled} and brought a pawn out`;
  return `${who} ${rolled}`;
}

export function ludoStatus(view: LudoView, seat: Viewer, names: [string, string]): string {
  if (view.phase === "over") return "Match over";
  const last = lastWords(view.last, seat, names);
  // A roll that moved a pawn on its own may have ended the turn; the words above already say so.
  const next =
    view.phase === "move"
      ? view.turn === seat ? "pick a pawn" : `${names[view.turn as Seat]} is picking a pawn`
      : view.turn === seat ? "your roll" : `${names[view.turn as Seat]} to roll`;
  return last ? `${last} · ${next}` : next[0].toUpperCase() + next.slice(1);
}
