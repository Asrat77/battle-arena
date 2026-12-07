import { expectimaxScores } from "./expectimax";
import { maxNScores } from "./maxN";
import type { ScoredMove, SearchConfig, SearchGame } from "./types";

interface Search<P, M> {
  g: SearchGame<P, M>;
  me: number;
  nodes: number;
  budget: number;
}

function search<P, M>(s: Search<P, M>, p: P, depth: number, alpha: number, beta: number): number {
  s.nodes++;
  if (depth === 0 || s.nodes > s.budget) return s.g.eval(p, s.me);
  const maximizing = s.g.toMove(p) === s.me;
  let best = maximizing ? -Infinity : Infinity;
  for (const m of s.g.moves(p)) {
    const next = s.g.apply(p, m);
    const v = s.g.isOver(next) ? s.g.eval(next, s.me) : search(s, next, depth - 1, alpha, beta);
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

/**
 * Score every legal move for the seat to move in `p` (higher is better), in
 * `moves()` order. Depth-limited alpha-beta with a node budget. Scores of moves
 * that fail low may be upper bounds only; the best move's score is exact and
 * ties with it are exact.
 */
export function scoreMoves<P, M>(g: SearchGame<P, M>, p: P, cfg: SearchConfig): ScoredMove<M>[] {
  if (g.players) return maxNScores(g, p, cfg);
  if (g.chance) return expectimaxScores(g, p, cfg);
  const me = g.toMove(p);
  const s: Search<P, M> = { g, me, nodes: 0, budget: cfg.nodes };
  const out: ScoredMove<M>[] = [];
  let best = -Infinity;
  for (const move of g.moves(p)) {
    const next = g.apply(p, move);
    // Window just under the best so far: ties stay exact, worse moves fail low.
    const v = g.isOver(next) ? g.eval(next, me) : search(s, next, cfg.depth - 1, best - 1, Infinity);
    out.push({ move, score: v });
    if (v > best) best = v;
  }
  return out;
}
