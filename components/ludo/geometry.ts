// Where everything sits on the 15×15 Ludo board. Pure maths, so it can be tested in Node.
// A square is (col, row) in board units; pawns may sit between squares (yards, the centre).

import { HOME, LAST_LOOP, LOOP, START, YARD } from "@/engine/games/ludo";
import type { Seat } from "@/engine/types";

export const GRID = 15;

export interface Pt { c: number; r: number }

/** The 52 loop squares in play order from seat 0's start square. */
export const LOOP_SQUARES: readonly Pt[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14], [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8],
  [0, 8], [0, 7], [0, 6],
].map(([c, r]) => ({ c, r }));

/** The five home-lane squares of a seat, nearest the loop first. */
export const LANE: readonly (readonly Pt[])[] = [
  [1, 2, 3, 4, 5].map((c) => ({ c, r: 7 })),
  [13, 12, 11, 10, 9].map((c) => ({ c, r: 7 })),
];

/** The spots a seat's four pawns wait on in its yard, two by two round the yard's centre. */
const yardSpots = (cx: number, cy: number): Pt[] =>
  [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].map(([dc, dr]) => ({ c: cx + dc, r: cy + dr }));
export const YARD_SPOTS: readonly (readonly Pt[])[] = [yardSpots(3, 3), yardSpots(12, 12)];

/** Where pawns rest in the centre, on their own side's triangle. */
export const HOME_SPOTS: readonly (readonly Pt[])[] = [
  [{ c: 6.5, r: 6.55 }, { c: 6.5, r: 6.85 }, { c: 6.5, r: 7.15 }, { c: 6.5, r: 7.45 }],
  [{ c: 8.5, r: 6.55 }, { c: 8.5, r: 6.85 }, { c: 8.5, r: 7.15 }, { c: 8.5, r: 7.45 }],
];

/** Where a pawn is drawn (centre of its square, in board units, +0.5 so squares are centred). */
export function spot(seat: Seat, token: number, progress: number): Pt {
  if (progress === YARD) return YARD_SPOTS[seat][token];
  if (progress === HOME) return HOME_SPOTS[seat][token];
  if (progress > LAST_LOOP) {
    const p = LANE[seat][progress - LAST_LOOP - 1];
    return { c: p.c + 0.5, r: p.r + 0.5 };
  }
  const p = LOOP_SQUARES[(START[seat] + progress) % LOOP];
  return { c: p.c + 0.5, r: p.r + 0.5 };
}

/** Progress values a pawn passes through going from `from` to `to`, `from` excluded. */
export function pathBetween(from: number, to: number): number[] {
  if (from === to) return [];
  if (to < from || to === YARD) return [to]; // sent back to the yard: no walking
  if (from === YARD) return [0]; // out of the yard onto the start square
  const out: number[] = [];
  for (let p = from + 1; p <= to; p++) out.push(p);
  return out;
}
