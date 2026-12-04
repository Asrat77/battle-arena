// Plain words for the Ludo status line, kept apart from the board so they can be tested in Node.
// With two seats players are called by name. With four, names are too long to repeat, so the
// status speaks in colours ("Green rolled 4") and the seat chips pair each colour with a name.

import { HOME, TURN_MS, YARD, type LudoLast, type LudoView } from "@/engine/games/ludo";
import type { AnySeat, AnyViewer } from "@/engine/types";
import { cap, colourOf } from "./seats";

export { TURN_MS };

/** How many of a seat's pawns are home. */
export const homeCount = (view: LudoView, seat: AnySeat) => view.tokens[seat].filter((p) => p === HOME).length;

/** Who a line is about: "You", the player's name (two seats) or their colour (four). */
export function who(seat: AnySeat, viewer: AnyViewer, names: readonly string[]): string {
  if (seat === viewer) return "You";
  return names.length > 2 ? cap(colourOf(names.length, seat)) : names[seat];
}

/** The newest roll, told from the viewer's side. Null before the first roll. */
export function lastWords(last: LudoLast | null, seat: AnyViewer, names: readonly string[]): string | null {
  if (!last) return null;
  const name = who(last.seat, seat, names);
  const rolled = last.die === 6 ? "rolled a 6" : `rolled ${last.die}`;
  if (last.skipped === "three-sixes") return `${name} rolled a third 6 · turn lost`;
  if (last.skipped === "no-move") return `${name} ${rolled} · no move`;
  if (last.captured) return `${name} ${rolled} and sent ${last.captured === 1 ? "a pawn" : "two pawns"} back to the yard`;
  if (last.to === HOME) return `${name} ${rolled} and got a pawn home`;
  if (last.from === YARD) return `${name} ${rolled} and brought a pawn out`;
  return `${name} ${rolled}`;
}

/** Seats that have left, told in colours: "Yellow is out". Empty with two seats. */
export function outWords(view: LudoView, viewer: AnyViewer): string[] {
  return view.out.map((s) => (s === viewer ? "You're out" : `${cap(colourOf(view.seats, s))} is out`));
}

/** What a seat on turn is up to, from the viewer's side. */
function next(view: LudoView, seat: AnyViewer, names: readonly string[]): string {
  const mine = view.turn === seat;
  const name = who(view.turn, seat, names);
  const four = names.length > 2;
  if (view.phase === "move") return mine ? (four ? "your turn: pick a pawn" : "pick a pawn") : `${name} is picking a pawn`;
  return mine ? (four ? "your turn: roll" : "your roll") : `${name} to roll`;
}

export function ludoStatus(view: LudoView, seat: AnyViewer, names: readonly string[]): string {
  if (view.phase === "over") return "Match over";
  if (seat !== "spectator" && view.out.includes(seat)) return "You’re out · the match goes on";
  const last = lastWords(view.last, seat, names);
  const n = next(view, seat, names);
  return last ? `${last} · ${n}` : n[0].toUpperCase() + n.slice(1);
}
