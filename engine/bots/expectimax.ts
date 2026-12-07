// Expectimax for games with chance nodes (dice). Decision nodes maximise for the
// searching seat and minimise for the opponent; chance nodes average over their
// outcomes. Deterministic: integer weights, fixed iteration order, a node budget
// instead of a clock. Depth counts decisions (moves), not chance nodes.
import type { ScoredMove, SearchConfig, SearchGame } from "./types";

interface Search<P, M> {
  g: SearchGame<P, M>;
  me: number;
  nodes: number;
  budget: number;
}

function value<P, M>(s: Search<P, M>, p: P, depth: number, rolls: number): number {
  s.nodes++;
  if (s.g.isOver(p) || s.nodes > s.budget) return s.g.eval(p, s.me);
  const outcomes = s.g.chance!(p);
  if (outcomes) {
    // Chains of forced passes and auto-moves never reach a decision, so rolls are capped too.
    if (rolls === 0) return s.g.eval(p, s.me);
    let sum = 0, total = 0;
    for (const o of outcomes) {
      sum += o.weight * value(s, o.p, depth, rolls - 1);
      total += o.weight;
    }
    return sum / total;
  }
  if (depth === 0) return s.g.eval(p, s.me);
  const maximizing = s.g.toMove(p) === s.me;
  let best = maximizing ? -Infinity : Infinity;
  for (const m of s.g.moves(p)) {
    const v = value(s, s.g.apply(p, m), depth - 1, rolls);
    if (maximizing ? v > best : v < best) best = v;
  }
  return best;
}

/**
 * Expected value of every legal move at decision node `p`, in `moves()` order.
 * The node budget is split evenly between root moves so each gets the same effort.
 */
export function expectimaxScores<P, M>(g: SearchGame<P, M>, p: P, cfg: SearchConfig): ScoredMove<M>[] {
  const me = g.toMove(p);
  const moves = g.moves(p);
  const share = Math.max(1, Math.floor(cfg.nodes / Math.max(1, moves.length)));
  return moves.map((move) => {
    const s: Search<P, M> = { g, me, nodes: 0, budget: share };
    return { move, score: value(s, g.apply(p, move), cfg.depth - 1, cfg.depth + 2) };
  });
}
