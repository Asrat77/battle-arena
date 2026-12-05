// Classical Gebeta (Kalah 6,4) engine: depth-limited alpha-beta over the
// 14-slot board. Synchronous and deterministic: the only randomness comes from
// the `Rng` the caller passes in, so replays and the ledger verify. Search
// effort is bounded by depth plus a node budget (never wall-clock time).

import type { Rng, Seat } from "../types";
import { PITS, TOTAL_SEEDS, legalPits, sow, storeOf } from "./gebeta";

export type BotLevel = "easy" | "medium" | "hard";

export interface LevelConfig {
  /** Search depth in moves (an extra turn counts as a move). */
  depth: number;
  /** Chance of ignoring the search and playing a random legal pit. */
  blunder: number;
  /** Hard cap on visited nodes per decision. */
  nodes: number;
}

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

interface Search {
  me: Seat;
  nodes: number;
  budget: number;
}

function ordered(board: readonly number[], seat: Seat): { pit: number; next: Next }[] {
  const moves = legalPits(board, seat).map((pit) => ({ pit, next: advance(board, seat, pit) }));
  // Extra turns and captures first, then the pit nearest the store.
  moves.sort((a, b) => b.next.gain - a.next.gain || b.pit - a.pit);
  return moves;
}

function alphaBeta(s: Search, board: readonly number[], turn: Seat, depth: number, alpha: number, beta: number): number {
  s.nodes++;
  if (depth === 0 || s.nodes > s.budget) return evaluate(board, s.me, false);
  const maximizing = turn === s.me;
  let best = maximizing ? -Infinity : Infinity;
  for (const { next } of ordered(board, turn)) {
    const v = next.over
      ? evaluate(next.board, s.me, true)
      : alphaBeta(s, next.board, next.turn, depth - 1, alpha, beta);
    if (maximizing) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

/** Score every legal pit for `seat` at the given depth (higher is better). */
export function scoreMoves(board: readonly number[], seat: Seat, depth: number, nodes = Infinity): { pit: number; score: number }[] {
  const s: Search = { me: seat, nodes: 0, budget: nodes };
  const out: { pit: number; score: number }[] = [];
  let best = -Infinity;
  for (const { pit, next } of ordered(board, seat)) {
    // Window just under the best so far: ties stay exact, worse moves fail low.
    const alpha = best - 1;
    const v = next.over
      ? evaluate(next.board, seat, true)
      : alphaBeta(s, next.board, next.turn, depth - 1, alpha, Infinity);
    out.push({ pit, score: v });
    if (v > best) best = v;
  }
  return out;
}

export function chooseMove(board: readonly number[], seat: Seat, level: BotLevel, rng: Rng): number {
  const cfg = LEVELS[level];
  const pits = legalPits(board, seat);
  if (pits.length === 1) return pits[0];
  if (cfg.blunder > 0 && rng.next() < cfg.blunder) return rng.pick(pits);
  const scored = scoreMoves(board, seat, cfg.depth, cfg.nodes);
  const top = Math.max(...scored.map((m) => m.score));
  return rng.pick(scored.filter((m) => m.score === top).map((m) => m.pit).sort((a, b) => a - b));
}
