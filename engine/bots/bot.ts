import type { Rng } from "../types";
import { scoreMoves } from "./alphaBeta";
import type { SearchGame, SearchLevel } from "./types";

/**
 * Pick a move for the seat to move in `p`: single legal move is forced, a
 * level's blunder chance plays a random legal move, otherwise the best-scoring
 * move wins with ties broken by the rng among equal best moves (sorted by id).
 */
export function chooseMove<P, M>(g: SearchGame<P, M>, p: P, level: SearchLevel, rng: Rng): M {
  const byId = (a: M, b: M) => g.id(a) - g.id(b);
  const legal = g.moves(p).sort(byId);
  if (legal.length === 1) return legal[0];
  if (level.blunder > 0 && rng.next() < level.blunder) return rng.pick(legal);
  const scored = scoreMoves(g, p, level);
  const top = Math.max(...scored.map((m) => m.score));
  return rng.pick(scored.filter((m) => m.score === top).map((m) => m.move).sort(byId));
}
