// Classical Gebeta (Kalah 6,4) engine: depth-limited alpha-beta over the
// 14-slot board. Synchronous and deterministic: the only randomness comes from
// the `Rng` the caller passes in, so replays and the ledger verify. Search
// effort is bounded by depth plus a node budget (never wall-clock time).
// Search, levels plumbing, blunder and tiebreaks live in engine/bots; this file
// is the Gebeta adapter (position, move ordering, evaluation).

import { chooseMove as kitChoose, scoreMoves as kitScore, type SearchGame, type SearchLevel } from "../bots";
import type { Rng, Seat } from "../types";
import { PITS, TOTAL_SEEDS, legalPits, sow, storeOf } from "./gebeta";

export type BotLevel = "easy" | "medium" | "hard";

export type LevelConfig = SearchLevel;

export const LEVELS: Record<BotLevel, LevelConfig> = {
  easy: { depth: 2, blunder: 0.2, nodes: 5_000 },
  medium: { depth: 6, blunder: 0, nodes: 60_000 },
  hard: { depth: 12, blunder: 0, nodes: 400_000 },
};

const WIN = 10_000;
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
const pitIdx = (seat: Seat, p: number) => (seat === 0 ? p : PITS + 1 + p);

interface Next {
  board: number[];
  turn: Seat;
  over: boolean;
  /** Seeds gained in the mover's store by this move (ordering hint). */
  gain: number;
}

function advance(board: readonly number[], seat: Seat, pit: number): Next {
  const r = sow(board, seat, pit);
  const b = r.board;
  const gain = b[storeOf(seat)] - board[storeOf(seat)];
  let side0 = 0;
  let side1 = 0;
  for (let p = 0; p < PITS; p++) {
    side0 += b[p];
    side1 += b[PITS + 1 + p];
  }
  if (side0 === 0 || side1 === 0) {
    b[storeOf(0)] += side0;
    b[storeOf(1)] += side1;
    for (let p = 0; p < PITS; p++) b[p] = b[PITS + 1 + p] = 0;
    return { board: b, turn: other(seat), over: true, gain };
  }
  return { board: b, turn: r.extraTurn ? seat : other(seat), over: false, gain: gain + (r.extraTurn ? 100 : 0) };
}

/** Score from `me`'s point of view; positive is good for `me`. */
function evaluate(board: readonly number[], me: Seat, over: boolean): number {
  const opp = other(me);
  const diff = board[storeOf(me)] - board[storeOf(opp)];
  if (over) return diff > 0 ? WIN + diff : diff < 0 ? -WIN + diff : 0;
  // A store past half the seeds can't be beaten.
  if (board[storeOf(me)] * 2 > TOTAL_SEEDS) return WIN + diff;
  if (board[storeOf(opp)] * 2 > TOTAL_SEEDS) return -WIN + diff;
  let mine = 0;
  let theirs = 0;
  for (let p = 0; p < PITS; p++) {
    mine += board[pitIdx(me, p)];
    theirs += board[pitIdx(opp, p)];
  }
  // Seeds on a side tend to end up in that side's store.
  return diff * 4 + (mine - theirs);
}

interface Pos {
  board: readonly number[];
  turn: Seat;
  over: boolean;
}
interface GMove {
  pit: number;
  next: Next;
}

const game: SearchGame<Pos, GMove> = {
  toMove: (p) => p.turn,
  isOver: (p) => p.over,
  moves(p) {
    const moves = legalPits(p.board, p.turn).map((pit) => ({ pit, next: advance(p.board, p.turn, pit) }));
    // Extra turns and captures first, then the pit nearest the store.
    moves.sort((a, b) => b.next.gain - a.next.gain || b.pit - a.pit);
    return moves;
  },
  apply: (_p, m) => ({ board: m.next.board, turn: m.next.turn, over: m.next.over }),
  id: (m) => m.pit,
  eval: (p, me) => evaluate(p.board, me as Seat, p.over),
};

const root = (board: readonly number[], seat: Seat): Pos => ({ board, turn: seat, over: false });

/** Score every legal pit for `seat` at the given depth (higher is better). */
export function scoreMoves(board: readonly number[], seat: Seat, depth: number, nodes = Infinity): { pit: number; score: number }[] {
  return kitScore(game, root(board, seat), { depth, nodes }).map((m) => ({ pit: m.move.pit, score: m.score }));
}

export function chooseMove(board: readonly number[], seat: Seat, level: BotLevel, rng: Rng): number {
  return kitChoose(game, root(board, seat), LEVELS[level], rng).pit;
}
