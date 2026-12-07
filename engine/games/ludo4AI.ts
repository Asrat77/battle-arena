// Ludo 4-seat search bot: max-n (engine/bots) over a position rebuilt from the
// player view. Each seat in play maximises its own value (progress, pawns out of
// the yard, pawns home, risk of being hit, minus the average of the others), so
// the bot also reasons about which opponent will hurt it. Dice are public chance:
// the next die is averaged over 1..6 and never read from the seed. Seats that are
// out are skipped. Deterministic: randomness only comes from the Rng the caller
// passes in, effort is bounded by depth plus a node budget (never wall-clock).

import { chooseMove as kitChoose, maxNScores, type SearchGame, type SearchLevel } from "../bots";
import type { AnySeat, Rng } from "../types";
import { HOME, LAST_LOOP, LOOP, YARD, capturesOf, isSafe, legalTokens, loopSquare, moveScore, target, type LudoView } from "./ludo";

export type SearchBotLevel = "medium" | "hard";

export const LEVELS4: Record<SearchBotLevel, SearchLevel> = {
  // Deeper max-n did not help in arena runs (depth 3 and 4 tied or lost to depth 2 while costing 5-8x the time),
  // so hard stops at depth 2; the budget only guards busy boards.
  medium: { depth: 1, blunder: 0, nodes: 3_000 },
  hard: { depth: 2, blunder: 0, nodes: 8_000 },
};

export interface Pos4 {
  tokens: number[][];
  out: number[];
  turn: number;
  /** The die waiting for a pawn to be picked, or null when the seat on turn must roll. */
  dice: number | null;
  /** Sixes in a row for the seat on turn, including a pending die. */
  sixes: number;
}

const WIN = 100_000;
const OUT = 40;
const isHome = (t: readonly number[]) => t.every((p) => p === HOME);
const playing = (p: Pos4) => p.tokens.map((_, i) => i).filter((i) => !p.out.includes(i));

/** The next seat in play after `from`. */
function nextSeat(p: Pick<Pos4, "tokens" | "out">, from: number): number {
  const n = p.tokens.length;
  for (let i = 1; i <= n; i++) {
    const seat = (from + i) % n;
    if (!p.out.includes(seat)) return seat;
  }
  return from;
}

/** The position the view shows. The 6-streak is only partly visible (the last roll), so it is read from `last`. */
export function positionOf4(view: LudoView, seat: AnySeat): Pos4 {
  const sixes = view.dice !== 6 ? 0 : view.last && view.last.seat === seat && view.last.die === 6 ? 2 : 1;
  return { tokens: view.tokens.map((t) => t.slice()), out: view.out.slice(), turn: seat, dice: view.dice, sixes };
}

/** Move a pawn by `die`; same seat rolls again on a 6, capture or reaching home. */
function step(p: Pos4, token: number, die: number, sixes: number): Pos4 {
  const seat = p.turn;
  const to = target(p.tokens[seat][token], die)!;
  const taken = capturesOf(p.tokens, seat as AnySeat, to);
  const tokens = p.tokens.map((t) => t.slice());
  tokens[seat][token] = to;
  for (const c of taken) tokens[c.seat][c.token] = YARD;
  const again = die === 6 || taken.length > 0 || to === HOME;
  if (again && !tokens.some(isHome)) return { ...p, tokens, dice: null, sixes };
  return { ...p, tokens, turn: nextSeat(p, seat), dice: null, sixes: 0 };
}

/** Worth of one seat's pawns: progress, pawns out and home, and risk of being hit on an exposed square. */
function worth(tokens: readonly number[][], seat: number): number {
  const n = tokens.length;
  let total = 0;
  const mine = tokens[seat];
  mine.forEach((prog, i) => {
    if (prog === YARD) return;
    const base = (prog + 1) * 4 + OUT;
    total += base;
    if (prog === HOME) { total += 40; return; }
    if (prog > LAST_LOOP) return;
    const sq = loopSquare(seat as AnySeat, prog, n)!;
    if (isSafe(sq)) { total += 6; return; }
    if (mine.some((q, j) => j !== i && q === prog)) return; // a pair cannot be captured
    // Each enemy pawn 1-6 squares behind can hit this pawn with one roll in six.
    let danger = 0;
    for (let foe = 0; foe < n; foe++) {
      if (foe === seat) continue;
      for (const q of tokens[foe]) {
        const at = loopSquare(foe as AnySeat, q, n);
        if (at === null) continue;
        const gap = (sq - at + LOOP) % LOOP;
        if (gap >= 1 && gap <= 6) danger++;
      }
    }
    total -= Math.round((base * danger) / 5);
  });
  return total;
}

export const ludo4Game: SearchGame<Pos4, number> = {
  toMove: (p) => p.turn,
  isOver: (p) => p.tokens.some(isHome) || playing(p).length <= 1,
  players: (p) => playing(p),
  moves(p) {
    const legal = legalTokens(p.tokens[p.turn], p.dice!);
    return legal.sort((a, b) => moveScore(p.tokens, p.turn as AnySeat, b, p.dice!) - moveScore(p.tokens, p.turn as AnySeat, a, p.dice!) || a - b);
  },
  apply: (p, token) => step(p, token, p.dice!, p.sixes),
  id: (token) => token,
  eval(p, me) {
    const home = p.tokens.findIndex(isHome);
    if (home >= 0) return home === me ? WIN : -WIN;
    const foes = playing(p).filter((x) => x !== me);
    if (foes.length === 0) return WIN;
    const rest = foes.reduce((sum, x) => sum + worth(p.tokens, x), 0);
    return worth(p.tokens, me) - Math.round(rest / foes.length);
  },
  chance(p) {
    if (p.dice !== null) return null;
    const seat = p.turn;
    const pass: Pos4 = { ...p, turn: nextSeat(p, seat), dice: null, sixes: 0 };
    const out: { p: Pos4; weight: number }[] = [];
    for (let die = 1; die <= 6; die++) {
      if (die === 6 && p.sixes >= 2) { out.push({ p: pass, weight: 1 }); continue; }
      const sixes = die === 6 ? p.sixes + 1 : 0;
      const legal = legalTokens(p.tokens[seat], die);
      if (legal.length === 0) out.push({ p: pass, weight: 1 });
      else if (legal.length === 1) out.push({ p: step(p, legal[0], die, sixes), weight: 1 });
      else out.push({ p: { ...p, dice: die, sixes }, weight: 1 });
    }
    return out;
  },
};

/** Expected own value of each pawn the seat can move now (higher is better). */
export function scoreMoves4(view: LudoView, seat: AnySeat, level: SearchBotLevel) {
  return maxNScores(ludo4Game, positionOf4(view, seat), LEVELS4[level]);
}

/** The pawn to move for a 4-seat view with a die waiting. */
export function chooseMove4(view: LudoView, seat: AnySeat, level: SearchBotLevel, rng: Rng): number {
  return kitChoose(ludo4Game, positionOf4(view, seat), LEVELS4[level], rng);
}
