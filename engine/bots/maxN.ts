// Max-n search for games with 3+ seats (and optional chance nodes). Every seat
// maximises its own value; a position's value is one number per seat, taken from
// `eval(p, seat)`. Chance nodes average the vectors. Deterministic: integer
// weights, fixed iteration order, a node budget instead of a clock. Depth counts
// decisions (moves), not chance nodes.
import type { ScoredMove, SearchConfig, SearchGame } from "./types";

interface Search<P, M> {
  g: SearchGame<P, M>;
  size: number;
  nodes: number;
  budget: number;
}

/** Heuristic value of `p` for every seat; seats not in play score 0. */
function leaf<P, M>(s: Search<P, M>, p: P): number[] {
  const v = new Array<number>(s.size).fill(0);
  for (const seat of s.g.players!(p)) v[seat] = s.g.eval(p, seat);
  return v;
}

function value<P, M>(s: Search<P, M>, p: P, depth: number, rolls: number): number[] {
  s.nodes++;
  if (s.g.isOver(p) || s.nodes > s.budget) return leaf(s, p);
  const outcomes = s.g.chance?.(p);
  if (outcomes) {
    // Chains of forced passes and auto-moves never reach a decision, so rolls are capped too.
    if (rolls === 0) return leaf(s, p);
    const sum = new Array<number>(s.size).fill(0);
    let total = 0;
    for (const o of outcomes) {
      const v = value(s, o.p, depth, rolls - 1);
      for (let i = 0; i < s.size; i++) sum[i] += o.weight * v[i];
      total += o.weight;
    }
    return sum.map((x) => x / total);
  }
  if (depth === 0) return leaf(s, p);
  const mover = s.g.toMove(p);
  let best: number[] | null = null;
  for (const m of s.g.moves(p)) {
    const v = value(s, s.g.apply(p, m), depth - 1, rolls);
    if (best === null || v[mover] > best[mover]) best = v;
  }
  return best ?? leaf(s, p);
}

/**
 * Value of every legal move for the seat to move in `p`, from that seat's own
 * component, in `moves()` order. The node budget is split evenly between root
 * moves so each gets the same effort. Requires `g.players`.
 */
export function maxNScores<P, M>(g: SearchGame<P, M>, p: P, cfg: SearchConfig): ScoredMove<M>[] {
  const me = g.toMove(p);
  const moves = g.moves(p);
  const size = Math.max(me, ...g.players!(p)) + 1;
  const share = Math.max(1, Math.floor(cfg.nodes / Math.max(1, moves.length)));
  return moves.map((move) => {
    const s: Search<P, M> = { g, size, nodes: 0, budget: share };
    return { move, score: value(s, g.apply(p, move), cfg.depth - 1, cfg.depth + 2)[me] };
  });
}
