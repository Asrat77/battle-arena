// Ludo 2-player search bot: expectimax (engine/bots) over a position rebuilt from
// the player view. Dice are public chance, so the bot only needs the view: the
// next die is averaged over 1..6 and never read from the seed. Deterministic:
// randomness only comes from the Rng the caller passes in, effort is bounded by
// depth plus a node budget (never wall-clock time).
//
// Four-player games are not searched here; `ludo.bot` keeps the heuristic bot for them.

import { chooseMove as kitChoose, expectimaxScores, type SearchGame, type SearchLevel } from "../bots";
import type { AnySeat, Rng } from "../types";
import { HOME, LAST_LOOP, LOOP, YARD, capturesOf, isSafe, legalTokens, loopSquare, moveScore, target, type LudoView } from "./ludo";

export type BotLevel = "easy" | "medium" | "hard";

/** `easy` is the original heuristic bot (kept in ludo.ts); search levels start at medium. */
export const LEVELS: Record<Exclude<BotLevel, "easy">, SearchLevel> = {
  medium: { depth: 1, blunder: 0, nodes: 4_000 },
  hard: { depth: 3, blunder: 0, nodes: 60_000 },
};

export interface Pos {
  tokens: number[][];
  turn: number;
  /** The die waiting for a pawn to be picked, or null when the seat on turn must roll. */
  dice: number | null;
  /** Sixes in a row for the seat on turn, including a pending die. */
  sixes: number;
}

const WIN = 100_000;

const OUT = 40;
const other = (seat: number): AnySeat => (1 - seat) as AnySeat;
const isHome = (t: readonly number[]) => t.every((p) => p === HOME);

/** The position the view shows. The 6-streak is only partly visible (the last roll), so it is read from `last`. */
export function positionOf(view: LudoView, seat: AnySeat): Pos {
  const sixes = view.dice !== 6 ? 0 : view.last && view.last.seat === seat && view.last.die === 6 ? 2 : 1;
  return { tokens: view.tokens.map((t) => t.slice()), turn: seat, dice: view.dice, sixes };
}

/** Move a pawn by `die`; same seat rolls again on a 6, capture or reaching home. */
function step(p: Pos, token: number, die: number, sixes: number): Pos {
  const seat = p.turn;
  const to = target(p.tokens[seat][token], die)!;
  const taken = capturesOf(p.tokens, seat as AnySeat, to);
  const tokens = p.tokens.map((t) => t.slice());
  tokens[seat][token] = to;
  for (const c of taken) tokens[c.seat][c.token] = YARD;
  const again = die === 6 || taken.length > 0 || to === HOME;
  if (again && !tokens.some(isHome)) return { tokens, turn: seat, dice: null, sixes };
  return { tokens, turn: other(seat), dice: null, sixes: 0 };
}

/** Worth of one seat's pawns: progress, pawns home, and risk of being hit on an exposed square. */
function worth(tokens: readonly number[][], seat: number): number {
  const foe = tokens[other(seat)];
  let total = 0;
  const mine = tokens[seat];
  mine.forEach((prog, i) => {
    if (prog === YARD) return;
    const base = (prog + 1) * 4 + OUT;
    total += base;
    if (prog === HOME) { total += 40; return; }
    if (prog > LAST_LOOP) return;
    const sq = loopSquare(seat as AnySeat, prog)!;
    if (isSafe(sq)) { total += 6; return; }
    if (mine.some((q, j) => j !== i && q === prog)) return; // a pair cannot be captured
    // Each enemy pawn 1-6 squares behind can hit this pawn with one roll in six.
    let danger = 0;
    for (const q of foe) {
      const at = loopSquare(other(seat), q);
      if (at === null) continue;
      const gap = (sq - at + LOOP) % LOOP;
      if (gap >= 1 && gap <= 6) danger++;
    }
    // A pawn in the yard of the enemy also threatens its own start square: ignored.
    total -= Math.round((base * danger) / 5);
  });
  return total;
}

export const ludoGame: SearchGame<Pos, number> = {
  toMove: (p) => p.turn,
  isOver: (p) => p.tokens.some(isHome),
  moves(p) {
    const legal = legalTokens(p.tokens[p.turn], p.dice!);
    return legal.sort((a, b) => moveScore(p.tokens, p.turn as AnySeat, b, p.dice!) - moveScore(p.tokens, p.turn as AnySeat, a, p.dice!) || a - b);
  },
  apply: (p, token) => step(p, token, p.dice!, p.sixes),
  id: (token) => token,
  eval(p, me) {
    const home = p.tokens.findIndex(isHome);
    if (home >= 0) return home === me ? WIN : -WIN;
    return worth(p.tokens, me) - worth(p.tokens, other(me));
  },
  chance(p) {
    if (p.dice !== null) return null;
    const seat = p.turn;
    const out: { p: Pos; weight: number }[] = [];
    for (let die = 1; die <= 6; die++) {
      const pass: Pos = { tokens: p.tokens, turn: other(seat), dice: null, sixes: 0 };
      if (die === 6 && p.sixes >= 2) { out.push({ p: pass, weight: 1 }); continue; }
      const sixes = die === 6 ? p.sixes + 1 : 0;
      const legal = legalTokens(p.tokens[seat], die);
      if (legal.length === 0) out.push({ p: pass, weight: 1 });
      else if (legal.length === 1) out.push({ p: step(p, legal[0], die, sixes), weight: 1 });
      else out.push({ p: { tokens: p.tokens, turn: seat, dice: die, sixes }, weight: 1 });
    }
    return out;
  },
};

/** Expected score of each pawn the seat can move now (higher is better). */
export function scoreMoves(view: LudoView, seat: AnySeat, level: Exclude<BotLevel, "easy">) {
  return expectimaxScores(ludoGame, positionOf(view, seat), LEVELS[level]);
}

/** The pawn to move for a view with a die waiting. */
export function chooseMove(view: LudoView, seat: AnySeat, level: Exclude<BotLevel, "easy">, rng: Rng): number {
  return kitChoose(ludoGame, positionOf(view, seat), LEVELS[level], rng);
}
