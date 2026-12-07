// Shared search-bot kit. A game writes one small adapter (SearchGame) that
// rebuilds a searchable position from its player view; the searchers, level
// table, blunder and tiebreak plumbing live here. Everything is synchronous and
// deterministic: the only randomness is the Rng the engine passes in, and
// effort is bounded by depth plus a node budget, never wall-clock time.

export interface SearchLevel {
  /** Search depth in moves (an extra turn counts as a move). */
  depth: number;
  /** Chance of ignoring the search and playing a random legal move. */
  blunder: number;
  /** Hard cap on visited nodes per decision. */
  nodes: number;
}

/** Adapter for a two-player zero-sum game with perfect information. */
export interface SearchGame<P, M> {
  /** Seat to move in `p`. */
  toMove(p: P): number;
  /** True once `p` has no further moves. Terminal positions are valued by `eval`. */
  isOver(p: P): boolean;
  /** Legal moves, ordered best-first (drives pruning). */
  moves(p: P): M[];
  /** Pure: the position after `m`. */
  apply(p: P, m: M): P;
  /** Stable integer id of a move, used for blunders and tiebreaks (ascending order). */
  id(m: M): number;
  /** Integer score of `p` from `me`'s point of view; higher is better for `me`. */
  eval(p: P, me: number): number;
}

export interface SearchConfig {
  depth: number;
  nodes: number;
}

export interface ScoredMove<M> {
  move: M;
  score: number;
}
