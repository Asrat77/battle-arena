import { rngForEntry } from "./rng";
import type { AnyGame, AnySeat, GameDef, LogEntry, Outcome } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Game<S> = GameDef<S, unknown, unknown, any>;

export interface MatchState<S> {
  state: S;
  outcome: Outcome | null;
  /** Seat count of the match. */
  seats: number;
}

export class ReplayError extends Error {
  constructor(
    readonly index: number,
    reason: string,
  ) {
    super(`log entry ${index}: ${reason}`);
    this.name = "ReplayError";
  }
}

/** Seat counts the game allows. */
export function allowedSeats(game: Game<unknown> | AnyGame): readonly number[] {
  return game.seats ?? [2];
}

export function initial<S>(game: Game<S>, seed: string, seats = 2): MatchState<S> {
  if (!allowedSeats(game).includes(seats)) throw new Error(`${game.id} cannot be played with ${seats} seats`);
  const state = game.setup({ seed, seats });
  return { state, outcome: game.outcome(state), seats };
}

const inRange = (seat: unknown, seats: number): seat is AnySeat =>
  typeof seat === "number" && Number.isInteger(seat) && seat >= 0 && seat < seats;

/** Why `entry` cannot be applied now, or null if it can. Covers system entries too. */
export function checkEntry<S>(game: Game<S>, cur: MatchState<S>, entry: LogEntry): string | null {
  if (cur.outcome) return "match is over";
  if (entry.seat === "system") {
    const move = entry.move;
    if (move.type === "timeout") return null;
    if (move.type === "forfeit") {
      if (!inRange(move.seat, cur.seats)) return "bad forfeit seat";
      if (cur.seats > 2 && game.outSeats?.(cur.state).includes(move.seat)) return "seat is already out";
      return null;
    }
    if (move.type === "abandon") return null;
    return "unknown system move";
  }
  if (!inRange(entry.seat, cur.seats)) return "bad seat";
  if (!game.activeSeats(cur.state).includes(entry.seat)) return "not your turn";
  return game.validate(cur.state, entry.seat, entry.move);
}

/**
 * Apply one log entry. The server and replay both go through here, so a
 * live match and its replay cannot diverge. Throws ReplayError if illegal.
 */
export function step<S>(game: Game<S>, seed: string, cur: MatchState<S>, entry: LogEntry, index: number): MatchState<S> {
  const reason = checkEntry(game, cur, entry);
  if (reason) throw new ReplayError(index, reason);
  const { seats } = cur;

  if (entry.seat === "system") {
    const move = entry.move;
    if (move.type === "forfeit") {
      if (seats === 2) {
        const winner = move.seat === 0 ? 1 : 0;
        return { state: cur.state, outcome: { winner, draw: false, reason: "forfeit" }, seats };
      }
      // With more seats the match goes on without that player.
      if (!game.forfeit) throw new ReplayError(index, `${game.id} has no forfeit for ${seats} seats`);
      const state = game.forfeit(cur.state, move.seat);
      return { state, outcome: game.outcome(state), seats };
    }
    if (move.type === "abandon") return { state: cur.state, outcome: { winner: null, draw: true, reason: "abandoned" }, seats };
    const state = game.onTimeout(cur.state, rngForEntry(seed, index));
    return { state, outcome: game.outcome(state), seats };
  }

  const state = game.apply(cur.state, entry.seat, entry.move);
  return { state, outcome: game.outcome(state), seats };
}

export function replay<S>(game: Game<S> | AnyGame, seed: string, log: readonly LogEntry[], seats = 2): MatchState<S> {
  const g = game as Game<S>;
  let cur = initial(g, seed, seats);
  log.forEach((entry, i) => {
    cur = step(g, seed, cur, entry, i);
  });
  return cur;
}
