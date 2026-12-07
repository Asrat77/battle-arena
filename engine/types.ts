// Shared contracts for every game. Pure TypeScript: runs in Node and the browser.

/** A seat in a 2-player game. Games with only 2 seats index tuples with it. */
export type Seat = 0 | 1;
export type Viewer = Seat | "spectator";
/** A seat in a game with up to 4 seats. */
export type AnySeat = 0 | 1 | 2 | 3;
export type AnyViewer = AnySeat | "spectator";

/** "abandon": every player dropped out, so the match ends as a draw (stakes go back). */
export type SystemMove = { type: "timeout" } | { type: "forfeit"; seat: AnySeat } | { type: "abandon" };

export type LogEntry =
  | { t: number; seat: AnySeat; move: unknown }
  | { t: number; seat: "system"; move: SystemMove };

export interface Outcome {
  winner: AnySeat | null;
  draw: boolean;
  reason: string;
  /** Finishing order, winner first. Set only when the match has more than 2 seats. */
  placings?: AnySeat[];
}

/** An outcome as 2-player code reads it: the winner is seat 0 or 1. */
export type TwoSeatOutcome = Omit<Outcome, "winner" | "placings"> & { winner: Seat | null };

/**
 * Narrow an outcome for code that only handles 2-player matches. Callers must
 * only pass outcomes of 2-seat matches (the record has 2 players).
 */
export function twoSeatOutcome(o: Outcome): TwoSeatOutcome {
  return o as TwoSeatOutcome;
}

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, n). */
  int(n: number): number;
  pick<T>(items: readonly T[]): T;
}

/** Z is the game's seat type: Seat for 2-player games, AnySeat for games that allow more. */
export interface GameDef<S, M, V, Z extends number = Seat> {
  id: string;
  name: string;
  /** Allowed seat counts. Default [2]. */
  seats?: readonly number[];
  setup(ctx: { seed: string; seats: number }): S;
  /** null = legal, else a reason. */
  validate(s: S, seat: Z, m: M): string | null;
  /** Pure: must not mutate s. */
  apply(s: S, seat: Z, m: M): S;
  /** Deterministic given the rng. */
  onTimeout(s: S, rng: Rng): S;
  /** Current phase timer length, or null for no timer. */
  deadlineMs(s: S): number | null;
  activeSeats(s: S): Z[];
  outcome(s: S): Outcome | null;
  view(s: S, viewer: Z | "spectator"): V;
  /** Published at match start. */
  commitments?(s: S): Record<string, string>;
  /** Published at match end. */
  reveal?(s: S): Record<string, unknown>;
  /** Bots only see their own view. `level` is one of `botLevels`; games without levels ignore it. */
  bot(view: V, seat: Z, rng: Rng, level?: string): M;
  /** Difficulty levels a player can pick for a bot match, easiest first, and the default. */
  botLevels?: { levels: readonly string[]; default: string };
  /** Levels the bot accepts but players cannot pick (arena benchmarks of a net not shipped yet). */
  hiddenBotLevels?: readonly string[];
  /** `name:hash` of the trained net behind a level, when there is one. Stored in the match record. */
  botPolicyId?(level: string): string | undefined;
  /** The state with that seat out of play. Required when `seats` allows more than 2. */
  forfeit?(s: S, seat: Z): S;
  /** Seats no longer in play, in the order they went out. */
  outSeats?(s: S): Z[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGame = GameDef<any, any, any, any>;

export interface MatchRecord {
  matchId: string;
  gameId: string;
  /** One per seat, so its length is the seat count. */
  players: string[];
  bot: boolean;
  /** Difficulty the bot played at. Only set for bot matches of games with levels. */
  botLevel?: string;
  /** Hash of the trained net that played, for levels backed by one, so the match can be re-explained later. */
  policyId?: string;
  seed: string;
  log: LogEntry[];
  outcome: Outcome;
  startedAt: number;
  endedAt: number;
}
