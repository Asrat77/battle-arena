// Where everything sits on the 15×15 Ludo board. Pure maths, so it can be tested in Node.
// A square is (col, row) in board units; pawns may sit between squares (yards, the centre).

import { HOME, LAST_LOOP, LOOP, startOf, YARD } from "@/engine/games/ludo";
import type { AnySeat, AnyViewer } from "@/engine/types";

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

/** The five home-lane squares of each quarter of the board, nearest the loop first. Quarter 0 is top-left, then clockwise. */
const turnCell = (p: Pt): Pt => ({ c: GRID - 1 - p.r, r: p.c });
export const LANE: readonly (readonly Pt[])[] = (() => {
  const q0 = [1, 2, 3, 4, 5].map((c) => ({ c, r: 7 }));
  const q1 = q0.map(turnCell), q2 = q1.map(turnCell), q3 = q2.map(turnCell);
  return [q0, q1, q2, q3];
})();

/** Quarter-turns clockwise of a point in board units (squares are centred on +0.5). */
export function turnPt(p: Pt, turns: number): Pt {
  let { c, r } = p;
  for (let i = ((turns % 4) + 4) % 4; i > 0; i--) [c, r] = [GRID - r, c];
  return { c, r };
}

/** The quarter of the board a seat starts in: two seats face each other, four take a corner each. */
export const quarterOf = (seats: number, seat: AnySeat): number => (seats > 2 ? seat : seat * 2);

/** Quarter-turns to draw the board with so the viewer's corner is bottom-left. Two seats are never turned; spectators see seat 0 there. */
export function rotation(viewer: AnyViewer, seats: number): number {
  if (seats <= 2) return 0;
  const q = quarterOf(seats, viewer === "spectator" ? 0 : viewer);
  return (3 - q + 4) % 4;
}

/** The spots a seat's four pawns wait on in its yard, two by two round the yard's centre. */
const yardSpots = (cx: number, cy: number): Pt[] =>
  [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].map(([dc, dr]) => ({ c: cx + dc, r: cy + dr }));
export const YARD_SPOTS: readonly (readonly Pt[])[] = [yardSpots(3, 3), yardSpots(12, 12)];

/** Where pawns rest in the centre, on their own side's triangle. */
export const HOME_SPOTS: readonly (readonly Pt[])[] = [
  [{ c: 6.5, r: 6.55 }, { c: 6.5, r: 6.85 }, { c: 6.5, r: 7.15 }, { c: 6.5, r: 7.45 }],
  [{ c: 8.5, r: 6.55 }, { c: 8.5, r: 6.85 }, { c: 8.5, r: 7.15 }, { c: 8.5, r: 7.45 }],
];
/** Four-seat centre spots: quarter 0's triangle, turned for the other seats. The pawn is drawn above its spot, so the column sits low. */
const HOME_SPOTS_Q0: readonly Pt[] = [0, 1, 2, 3].map((t) => ({ c: 6.55, r: 7.2 + t * 0.3 }));

/** The yard's centre for a seat, before the board is turned for the viewer. */
export function yardCentre(seats: number, seat: AnySeat): Pt {
  return seats > 2 ? turnPt({ c: 3, r: 3 }, seat) : { c: seat ? 12 : 3, r: seat ? 12 : 3 };
}

/** Where a pawn is drawn (centre of its square, in board units), with the board turned `turns` quarters. */
export function spot(seat: AnySeat, token: number, progress: number, seats = 2, turns = 0): Pt {
  const q = quarterOf(seats, seat);
  const four = seats > 2;
  let p: Pt;
  if (progress === YARD) p = four ? turnPt(YARD_SPOTS[0][token], q) : YARD_SPOTS[seat][token];
  else if (progress === HOME) p = four ? turnPt(HOME_SPOTS_Q0[token], q) : HOME_SPOTS[seat][token];
  else if (progress > LAST_LOOP) {
    const l = LANE[q][progress - LAST_LOOP - 1];
    p = { c: l.c + 0.5, r: l.r + 0.5 };
  } else {
    const l = LOOP_SQUARES[(startOf(seats, seat) + progress) % LOOP];
    p = { c: l.c + 0.5, r: l.r + 0.5 };
  }
  return turnPt(p, turns);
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
