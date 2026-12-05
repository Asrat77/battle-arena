// Golden transitions for the Gebeta rules, so a port (the C environment) can be
// checked against `engine/games/gebeta.ts` line by line. See PARITY.md.
import { gebeta, legalPits, PITS, TOTAL_SEEDS, type GebetaState } from "../games/gebeta";
import type { LogEntry, Seat } from "../types";

/** One move. `board` is the 14-slot board: seat 0 pits 0-5, seat 0 store, seat 1 pits 0-5, seat 1 store. */
export interface Transition {
  board: number[];
  seat: Seat;
  pit: number;
  after: number[];
  /** Whose turn it is next (equals `seat` after an extra turn). */
  turn: Seat;
  over: boolean;
  extraTurn: boolean;
  captured: number;
  /** "random" | "edge:<name>" | "match:<id>". */
  src: string;
  /** True when the move came from the turn timer (leftmost non-empty pit). */
  timeout?: boolean;
}

const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

/** Apply one move through the real engine and describe it. `before.turn` is not required to equal `seat` for hand-built cases. */
export function transition(board: readonly number[], seat: Seat, pit: number, src: string, timeout = false): Transition {
  const before: GebetaState = { board: board.slice(), turn: seat, moves: 0, last: null, over: false };
  const err = gebeta.validate(before, seat, { pit });
  if (err) throw new Error(`${src}: illegal move (${err}): ${JSON.stringify({ board, seat, pit })}`);
  const s = timeout ? gebeta.onTimeout(before, { next: () => 0 } as never) : gebeta.apply(before, seat, { pit });
  const t: Transition = {
    board: board.slice(),
    seat,
    pit,
    after: s.board,
    turn: s.turn,
    over: s.over,
    extraTurn: s.last!.extraTurn,
    captured: s.last!.captured,
    src,
  };
  if (timeout) t.timeout = true;
  return t;
}

// ---- random games ---------------------------------------------------------

/** mulberry32: small, fast and identical everywhere, so a seed names one file. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Play `games` random games, calling `emit` for each step. */
export function randomGames(games: number, seed: number, emit: (t: Transition) => void): { moves: number } {
  const rand = prng(seed);
  let moves = 0;
  for (let g = 0; g < games; g++) {
    let s = gebeta.setup({ seed: String(g), seats: 2 });
    while (!s.over) {
      const legal = legalPits(s.board, s.turn);
      const pit = legal[Math.floor(rand() * legal.length)];
      const t = transition(s.board, s.turn, pit, "random");
      emit(t);
      moves++;
      s = { ...s, board: t.after, turn: t.turn, over: t.over };
    }
  }
  return { moves };
}

// ---- hand-written edge cases ----------------------------------------------

const row = (p0: number[], s0: number, p1: number[], s1: number) => [...p0, s0, ...p1, s1];

export function edgeCases(): Transition[] {
  const e = (name: string, board: number[], seat: Seat, pit: number) => {
    if (board.reduce((a, n) => a + n, 0) !== TOTAL_SEEDS) throw new Error(`edge:${name}: board must hold ${TOTAL_SEEDS} seeds`);
    return transition(board, seat, pit, `edge:${name}`);
  };
  return [
    // 13+ seeds: a lap of 13 slots (14 minus the skipped store) returns to the start pit.
    e("lap-13-lands-in-start-pit-and-captures-seat0", row([13, 0, 0, 0, 0, 0], 0, [7, 7, 7, 7, 7, 0], 0), 0, 0),
    e("lap-13-lands-in-start-pit-and-captures-seat1", row([7, 7, 7, 7, 7, 0], 0, [13, 0, 0, 0, 0, 0], 0), 1, 0),
    e("lap-16-skips-opponent-store", row([0, 0, 0, 0, 0, 16], 8, [8, 8, 8, 0, 0, 0], 0), 0, 5),
    e("lap-16-seat1-skips-store-6", row([8, 8, 8, 0, 0, 0], 0, [0, 0, 0, 0, 0, 16], 8), 1, 5),
    e("lap-19-ends-in-own-store-extra-turn", row([19, 0, 0, 0, 0, 0], 0, [4, 4, 4, 4, 4, 4], 5), 0, 0),
    // 6 -> own store at 6 from pit 0 (extra turn); seat 1 same.
    e("extra-turn-seat0", row([6, 4, 4, 4, 4, 4], 0, [4, 4, 4, 4, 4, 2], 0), 0, 0),
    e("extra-turn-seat1", row([4, 4, 4, 4, 4, 2], 0, [6, 4, 4, 4, 4, 4], 0), 1, 0),
    // Capture, normal.
    e("capture-seat0", row([1, 0, 4, 4, 4, 4], 0, [4, 4, 5, 4, 4, 3], 7), 0, 0),
    e("capture-seat1", row([4, 4, 4, 5, 4, 3], 7, [1, 0, 4, 4, 4, 4], 0), 1, 0),
    // Landing in an empty own pit with an empty opposite pit: no capture (variant rule).
    e("no-capture-empty-opposite", row([1, 0, 4, 4, 4, 4], 0, [4, 4, 4, 4, 0, 4], 11), 0, 0),
    // Landing in an empty pit on the opponent's side: no capture.
    e("no-capture-opponent-side", row([0, 0, 0, 0, 1, 2], 0, [0, 4, 4, 4, 4, 4], 25), 0, 5),
    // Capture that empties the opponent's side: sweep ends the game.
    e("capture-empties-opponent-side", row([1, 0, 4, 4, 4, 4], 10, [0, 0, 0, 0, 3, 0], 18), 0, 0),
    e("capture-empties-opponent-side-seat1", row([0, 0, 0, 0, 3, 0], 18, [1, 0, 4, 4, 4, 4], 10), 1, 0),
    // Move that empties the mover's own side: opponent sweeps their pits.
    e("last-seed-into-store-ends-game", row([0, 0, 0, 0, 0, 1], 20, [3, 4, 0, 0, 0, 0], 20), 0, 5),
    e("mover-side-empties", row([0, 0, 0, 0, 1, 0], 10, [3, 4, 5, 0, 0, 0], 25), 0, 4),
    // Extra turn on the final move: game over, so the turn must pass (not stay with the mover).
    e("extra-turn-on-final-move", row([0, 0, 0, 0, 0, 1], 22, [2, 0, 0, 0, 0, 0], 23), 0, 5),
    e("extra-turn-on-final-move-seat1", row([2, 0, 0, 0, 0, 0], 23, [0, 0, 0, 0, 0, 1], 22), 1, 5),
    // Final move that is also an extra turn with the opponent side already empty after sowing.
    e("extra-turn-final-opponent-empty", row([0, 0, 0, 0, 2, 0], 20, [0, 0, 0, 0, 0, 0], 26), 0, 4),
    // Draw-ish: equal stores after sweep.
    e("sweep-draw", row([0, 0, 0, 0, 0, 1], 23, [1, 0, 0, 0, 0, 0], 23), 0, 5),
  ];
}

// ---- real matches -----------------------------------------------------------

/** Walk a finished Gebeta match log and return one transition per played move. Forfeit/abandon entries carry no board change and are skipped. */
export function transitionsFromLog(matchId: string, log: readonly LogEntry[]): Transition[] {
  let s = gebeta.setup({ seed: matchId, seats: 2 });
  const out: Transition[] = [];
  for (const [i, entry] of log.entries()) {
    const src = `match:${matchId}`;
    if (entry.seat === "system") {
      if (entry.move.type !== "timeout") continue;
      if (s.over) throw new Error(`${src}: entry ${i} after game over`);
      const pit = legalPits(s.board, s.turn)[0];
      const t = transition(s.board, s.turn, pit, src, true);
      out.push(t);
      s = { ...s, board: t.after, turn: t.turn, over: t.over };
      continue;
    }
    const pit = (entry.move as { pit: number }).pit;
    if (entry.seat !== s.turn) throw new Error(`${src}: entry ${i} seat ${entry.seat} but turn is ${s.turn}`);
    const t = transition(s.board, entry.seat as Seat, pit, src);
    out.push(t);
    s = { ...s, board: t.after, turn: t.turn, over: t.over };
  }
  return out;
}

// ---- validation --------------------------------------------------------------

/** Re-run every line through the engine and check invariants. Returns an error string with the 1-based line number, or null. */
export function checkLine(line: string, n: number): string | null {
  let t: Transition;
  try {
    t = JSON.parse(line) as Transition;
  } catch {
    return `line ${n}: not JSON`;
  }
  try {
    const sum = (b: number[]) => b.reduce((a, x) => a + x, 0);
    if (t.board.length !== 14 || t.after.length !== 14) return `line ${n}: board must have 14 slots`;
    if (sum(t.board) !== TOTAL_SEEDS || sum(t.after) !== TOTAL_SEEDS) return `line ${n}: seeds not conserved`;
    if (t.pit < 0 || t.pit >= PITS) return `line ${n}: pit out of range`;
    const again = transition(t.board, t.seat, t.pit, t.src, t.timeout === true);
    for (const k of ["after", "turn", "over", "extraTurn", "captured"] as const) {
      if (JSON.stringify(again[k]) !== JSON.stringify(t[k])) return `line ${n}: ${k} differs from the engine`;
    }
    if (!t.over && t.turn !== t.seat && t.extraTurn) return `line ${n}: extra turn but turn passed`;
    if (t.over && t.turn !== other(t.seat)) return `line ${n}: game over must pass the turn`;
  } catch (e) {
    return `line ${n}: ${(e as Error).message}`;
  }
  return null;
}
