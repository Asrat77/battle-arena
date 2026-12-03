// Test-only game for 2 to 4 seats, used by engine and runtime tests. Not registered.
// Seats take turns adding 1 to their own counter; the first to 3 wins. A seat
// that forfeits is out and play goes on; the last seat still in play wins.
// Each seat also gets a committed token from the seed, to test commitments.

import { hashValue } from "../hash";
import { createRng } from "../rng";
import type { AnySeat, GameDef, Outcome } from "../types";

export type RaceMove = { type: "add" };

export interface RaceState {
  seats: number;
  turn: AnySeat;
  counts: number[];
  /** Seats no longer in play, in the order they went out. */
  out: AnySeat[];
  tokens: string[];
}

export type RaceView = Omit<RaceState, "tokens">;

export const RACE_TO = 3;

const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => i as AnySeat);
const inPlay = (s: RaceState) => seatsOf(s.seats).filter((x) => !s.out.includes(x));

/** The next seat after `from` that is still in play. */
function next(s: RaceState, from: AnySeat): AnySeat {
  for (let i = 1; i <= s.seats; i++) {
    const seat = ((from + i) % s.seats) as AnySeat;
    if (!s.out.includes(seat)) return seat;
  }
  return from;
}

function add(s: RaceState, seat: AnySeat): RaceState {
  const counts = s.counts.slice();
  counts[seat] += 1;
  return { ...s, counts, turn: next(s, seat) };
}

/** Winner first, then seats in play by count, then turn order after the winner, then out seats latest first. */
function placings(s: RaceState, winner: AnySeat): AnySeat[] {
  const after = (x: AnySeat) => (x - winner + s.seats) % s.seats;
  const rest = inPlay(s)
    .filter((x) => x !== winner)
    .sort((a, b) => s.counts[b] - s.counts[a] || after(a) - after(b));
  return [winner, ...rest, ...s.out.slice().reverse()];
}

function finish(s: RaceState, winner: AnySeat, reason: string): Outcome {
  return { winner, draw: false, reason, ...(s.seats > 2 ? { placings: placings(s, winner) } : {}) };
}

export const testRace: GameDef<RaceState, RaceMove, RaceView, AnySeat> = {
  id: "test-race",
  name: "Test Race",
  seats: [2, 3, 4],

  setup({ seed, seats }) {
    const rng = createRng(`${seed}:setup`);
    return { seats, turn: 0, counts: seatsOf(seats).map(() => 0), out: [], tokens: seatsOf(seats).map(() => String(rng.int(1e6))) };
  },

  validate(s, seat, m) {
    if (seat !== s.turn) return "not your turn";
    if (typeof m !== "object" || m === null || (m as { type?: unknown }).type !== "add") return "move must be {type: 'add'}";
    return null;
  },

  apply: (s, seat) => add(s, seat),
  onTimeout: (s) => add(s, s.turn),
  deadlineMs: () => 10_000,
  activeSeats: (s) => [s.turn],

  outcome(s) {
    const top = seatsOf(s.seats).find((x) => s.counts[x] >= RACE_TO);
    if (top !== undefined) return finish(s, top, `reached ${RACE_TO}`);
    const left = inPlay(s);
    if (left.length === 1) return finish(s, left[0], "last one in play");
    return null;
  },

  view: ({ tokens: _tokens, ...v }) => v,

  commitments: (s) => Object.fromEntries(s.tokens.map((t, i) => [String(i), hashValue(t)])),

  bot: () => ({ type: "add" }),

  forfeit(s, seat) {
    const out = [...s.out, seat];
    const st = { ...s, out };
    return { ...st, turn: s.turn === seat ? next(st, seat) : s.turn };
  },

  outSeats: (s) => s.out,
};
