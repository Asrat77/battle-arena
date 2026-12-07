// Bot-vs-bot arena: plays seeded matches through the real game definitions and
// reports win rates and time per move. Pure engine code, no server needed.
import { createRng } from "../rng";
import type { AnyGame, AnySeat, Outcome } from "../types";

export interface SideStats {
  /** Display name, e.g. "hard" or "hard#2" when both sides share a level. */
  label: string;
  level: string;
  wins: number;
  moves: number;
  totalMs: number;
  maxMs: number;
}

export interface ArenaResult {
  game: string;
  games: number;
  draws: number;
  /** Matches stopped at the ply cap (counted as draws). */
  capped: number;
  /** Sides in the order given. Side 0 is seat 0 in even games, rotated each game. */
  sides: SideStats[];
  seed: string;
}

export const IDLE = "idle";
const MAX_PLIES = 5000;

/** Level for a side: a game bot level, or "idle" = the game's timeout move (a weak baseline). */
function pickMove(game: AnyGame, state: unknown, seat: AnySeat, label: string, rng: ReturnType<typeof createRng>) {
  if (label === IDLE) return null;
  return game.bot(game.view(state, seat), seat, rng, label);
}

export interface MatchOpts {
  seed: string;
  /** Label per seat (a bot level or "idle"). */
  labels: string[];
  onMove?: (seat: AnySeat, ms: number) => void;
}

/** Play one match to the end. Returns the outcome (null if the ply cap was hit). */
export function playMatch(game: AnyGame, opts: MatchOpts): Outcome | null {
  const seats = opts.labels.length;
  let state = game.setup({ seed: opts.seed, seats });
  const rng = createRng(`${opts.seed}#arena`);
  for (let ply = 0; ply < MAX_PLIES; ply++) {
    const out = game.outcome(state);
    if (out) return out;
    const active = game.activeSeats(state);
    if (active.length === 0) {
      // A pause phase (e.g. between rounds): the server's timer fires, so do the same.
      if (game.deadlineMs(state) === null) throw new Error(`${game.id}: no active seat, no timer and no outcome`);
      state = game.onTimeout(state, rng);
      continue;
    }
    const seat = active[0] as AnySeat;
    const t0 = performance.now();
    const move = pickMove(game, state, seat, opts.labels[seat], rng);
    if (move === null) {
      state = game.onTimeout(state, rng);
    } else {
      const why = game.validate(state, seat, move);
      if (why) throw new Error(`${game.id}: bot "${opts.labels[seat]}" made an illegal move at ply ${ply} (${why})`);
      state = game.apply(state, seat, move);
    }
    opts.onMove?.(seat, performance.now() - t0);
  }
  return null;
}

/** Play `n` matches between side labels, rotating which seat each side takes. */
export function runArena(game: AnyGame, sideLevels: string[], n: number, seed = "arena", seats = 2): ArenaResult {
  const sides: SideStats[] = sideLevels.map((level, i) => ({
    level,
    label: sideLevels.filter((l) => l === level).length > 1 ? `${level}#${i + 1}` : level,
    wins: 0, moves: 0, totalMs: 0, maxMs: 0 }));
  let draws = 0;
  let capped = 0;
  for (let g = 0; g < n; g++) {
    // Side index for each seat: rotate so each side gets every seat position equally often.
    const sideOfSeat = Array.from({ length: seats }, (_, s) => (s + g) % sideLevels.length);
    const labels = sideOfSeat.map((i) => sideLevels[i]);
    const out = playMatch(game, {
      seed: `${seed}:${g}`,
      labels,
      onMove: (seat, ms) => {
        const st = sides[sideOfSeat[seat]];
        st.moves++;
        st.totalMs += ms;
        if (ms > st.maxMs) st.maxMs = ms;
      },
    });
    if (!out) capped++;
    if (!out || out.draw || out.winner === null) draws++;
    else sides[sideOfSeat[out.winner]].wins++;
  }
  return { game: game.id, games: n, draws, capped, sides, seed };
}

export function formatResult(r: ArenaResult): string {
  const pct = (x: number) => ((100 * x) / r.games).toFixed(1).padStart(5) + "%";
  const lines = [`${r.game}: ${r.games} games, seed "${r.seed}", ${r.draws} draws${r.capped ? ` (${r.capped} hit the ply cap)` : ""}`];
  for (const s of r.sides) {
    const avg = s.moves ? s.totalMs / s.moves : 0;
    lines.push(
      `  ${s.label.padEnd(8)} wins ${String(s.wins).padStart(4)} ${pct(s.wins)}   avg ${avg.toFixed(2)} ms/move   max ${s.maxMs.toFixed(1)} ms   (${s.moves} moves)`,
    );
  }
  return lines.join("\n");
}
