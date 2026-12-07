// Ludo: a race round the board for 2 or 4 players. Each seat has four pawns that
// start in the yard, need a 6 to come out, run once round the 52-square loop,
// climb their own 5-square home lane and stop on the centre square. First to
// bring all four pawns home wins.
//
// With 4 seats a player can go out (they leave, or miss three turns in a row):
// their pawns leave the board and play goes on clockwise without them. The
// match still ends when the first player is home, and `placings` ranks the rest.
//
// Dice come from the match seed (roll n = hash of seed and n), so a replay of
// the log rolls the same numbers. The seed stays out of every view, so the next
// roll cannot be known before it is made.

import { createRng } from "../rng";
import { chooseMove, type BotLevel } from "./ludoAI";
import { chooseMove4 } from "./ludo4AI";
import type { AnySeat, GameDef, Outcome, Rng } from "../types";

export const TURN_MS = 30_000;
/** Pawns per seat. */
export const TOKENS = 4;
/** Squares on the shared loop. */
export const LOOP = 52;
/** Where each seat's pawns enter the loop in a 2-player game: opposite corners. */
export const START: readonly [number, number] = [0, 26];
/** Where each seat's pawns enter the loop in a 4-player game, clockwise from seat 0. */
export const START_4: readonly [number, number, number, number] = [0, 13, 26, 39];
/** Missed turns in a row that put a player out (4 seats only). */
export const AFK_TURNS = 3;
/** Progress values: -1 yard, 0..50 on the loop, 51..55 home lane, 56 home. */
export const YARD = -1;
export const LAST_LOOP = 50;
export const HOME = 56;
/** Start squares and the star squares eight on from them. Nobody is captured here. */
export const SAFE: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

export const rules = [
  "Each player has four pawns waiting in the yard. Take turns rolling one die.",
  "Roll a 6 to bring a pawn out onto your start square. Otherwise move a pawn forward by the number you rolled.",
  "Pawns run once round the loop, then turn into their own home lane. A pawn needs the exact roll to land on the centre.",
  "Land on a lone opposing pawn and it goes back to its yard. Start squares and star squares are safe, and so is any square where two pawns of one colour stand together.",
  "A 6, a capture or a pawn reaching home earns another roll. Three 6s in a row lose the turn.",
  "If only one pawn can move, it moves for you. If none can, the turn passes.",
  "Bring all four pawns home first to win. Each turn lasts 30 seconds. On timeout the die is rolled, or the best pawn is moved, for you.",
];

/** The rules for a 4-player game: the shared lines, then how the match ends and how players go out. */
export const rules4 = [
  ...rules.slice(0, -1),
  "Turns go clockwise. The first player to bring all four pawns home wins, and the match ends there. Everyone else is placed by pawns home, then by how far their pawns have got.",
  "Each turn lasts 30 seconds. On timeout the die is rolled, or the best pawn is moved, for you. Miss three turns in a row and you are out.",
  "If you leave, you are out: your pawns leave the board and the others play on. The last player still in wins.",
];

/** The rules to show for a seat count. */
export const rulesFor = (seats: number): readonly string[] => (seats > 2 ? rules4 : rules);

export type LudoMove = { type: "roll" } | { type: "move"; token: number };

export interface LudoLast {
  seat: AnySeat;
  die: number;
  /** The pawn that moved, or null when nothing could move. */
  token: number | null;
  from: number;
  to: number;
  /** Opposing pawns sent back to the yard by this move. */
  captured: number;
  /** True when the pawn moved without being asked because it was the only legal one. */
  auto: boolean;
  /** Why the roll moved nothing. */
  skipped: "no-move" | "three-sixes" | null;
}

export interface LudoState {
  seed: string;
  /** Seat count: 2 or 4. */
  seats: number;
  turn: AnySeat;
  /** Dice rolled so far; the next die is number `rolls`. */
  rolls: number;
  /** A die rolled and waiting for the seat to pick a pawn. */
  dice: number | null;
  /** Sixes rolled in a row by the seat on turn. */
  sixes: number;
  /** Pawn progress per seat. */
  tokens: number[][];
  /** Seats no longer in play, in the order they went out. Always empty with 2 seats. */
  out: AnySeat[];
  /** Timed-out turns in a row, per seat. Only counted with more than 2 seats. */
  missed: number[];
  /** The seat on turn has already had a timeout counted this turn. */
  lapsed: boolean;
  last: LudoLast | null;
}

export interface LudoView {
  phase: "roll" | "move" | "over";
  seats: number;
  turn: AnySeat;
  /** The die waiting for a pawn to be picked. */
  dice: number | null;
  tokens: number[][];
  out: AnySeat[];
  missed: number[];
  /** Pawns the viewer could move now; empty unless it is their turn to pick. */
  legal: number[];
  last: LudoLast | null;
  rolls: number;
}

const seatList = (seats: number) => Array.from({ length: seats }, (_, i) => i as AnySeat);

/** Where a seat's pawns enter the loop, for a seat count. Every per-seat board value derives from this. */
export function startOf(seats: number, seat: AnySeat): number {
  const starts: readonly number[] = seats > 2 ? START_4 : START;
  if (seat >= starts.length) throw new Error(`no seat ${seat} with ${seats} seats`);
  return starts[seat]!;
}

/** The loop square a pawn stands on, or null in the yard, the lane or at home. */
export function loopSquare(seat: AnySeat, progress: number, seats = 2): number | null {
  return progress >= 0 && progress <= LAST_LOOP ? (startOf(seats, seat) + progress) % LOOP : null;
}

/** Seats still in play. */
export const inPlay = (s: Pick<LudoState, "seats" | "out">): AnySeat[] => seatList(s.seats).filter((x) => !s.out.includes(x));

/** The next seat clockwise after `from` that is still in play. */
function nextSeat(s: Pick<LudoState, "seats" | "out">, from: AnySeat): AnySeat {
  for (let i = 1; i <= s.seats; i++) {
    const seat = ((from + i) % s.seats) as AnySeat;
    if (!s.out.includes(seat)) return seat;
  }
  return from;
}

export const isSafe = (square: number) => SAFE.includes(square);

/** Where a pawn with `progress` ends up after `die`, or null if it cannot move. */
export function target(progress: number, die: number): number | null {
  if (progress === HOME) return null;
  if (progress === YARD) return die === 6 ? 0 : null;
  return progress + die <= HOME ? progress + die : null;
}

/** Pawns that can move by `die`. Pawns standing on the same spot (say, several in the yard) are one choice. */
export function legalTokens(tokens: readonly number[], die: number): number[] {
  return tokens.flatMap((p, i) => (target(p, die) === null || tokens.indexOf(p) !== i ? [] : [i]));
}

/** The die a seed gives for roll number n. */
export const dieAt = (seed: string, n: number): number => createRng(`${seed}:die:${n}`).int(6) + 1;

const isHome = (tokens: readonly number[]) => tokens.every((p) => p === HOME);
const homeSeat = (s: LudoState) => seatList(s.seats).find((x) => isHome(s.tokens[x]));
const isOver = (s: LudoState) => homeSeat(s) !== undefined || inPlay(s).length <= 1;

/** Every seat but `seat`. Out seats have no pawns on the loop, so they never capture or block. */
const opponents = (tokens: readonly number[][], seat: AnySeat) => seatList(tokens.length).filter((x) => x !== seat);

/** A captured pawn: its seat and index. */
export interface Capture {
  seat: AnySeat;
  token: number;
}

/**
 * The opposing pawns a move to `to` would capture: on an unsafe square, every
 * opponent with a lone pawn there loses it. A pair of one colour is never captured.
 */
export function capturesOf(tokens: readonly number[][], seat: AnySeat, to: number): Capture[] {
  const seats = tokens.length;
  const square = loopSquare(seat, to, seats);
  if (square === null || isSafe(square)) return [];
  return opponents(tokens, seat).flatMap((foe) => {
    const there = tokens[foe].flatMap((p, i) => (loopSquare(foe, p, seats) === square ? [i] : []));
    return there.length === 1 ? [{ seat: foe, token: there[0] }] : [];
  });
}

/** The pawns of the one opponent a move to `to` would capture, in a 2-player game. */
export function capturedAt(tokens: readonly number[][], seat: AnySeat, to: number): number[] {
  return capturesOf(tokens, seat, to).map((c) => c.token);
}

/** How many opposing pawns a move to `to` would capture. */
export const capturesAt = (tokens: readonly number[][], seat: AnySeat, to: number): number => capturesOf(tokens, seat, to).length;

/** Hand the turn to the next seat in play. */
const passTurn = (s: LudoState): LudoState => ({ ...s, turn: nextSeat(s, s.turn), dice: null, sixes: 0, lapsed: false });

function pass(s: LudoState, last: LudoLast): LudoState {
  return passTurn({ ...s, last });
}

/** Move one pawn by the pending die and work out who rolls next. */
function moveToken(s: LudoState, token: number, die: number, auto: boolean): LudoState {
  const seat = s.turn;
  const from = s.tokens[seat][token];
  const to = target(from, die)!;
  const taken = capturesOf(s.tokens, seat, to);
  const tokens = s.tokens.map((t) => t.slice());
  tokens[seat][token] = to;
  taken.forEach((c) => { tokens[c.seat][c.token] = YARD; });
  const captured = taken.length;
  const last: LudoLast = { seat, die, token, from, to, captured, auto, skipped: null };
  const next: LudoState = { ...s, tokens, dice: null, last };
  const again = die === 6 || captured > 0 || to === HOME;
  return again && !isOver(next) ? next : passTurn(next);
}

function roll(s: LudoState): LudoState {
  const seat = s.turn;
  const die = dieAt(s.seed, s.rolls);
  const rolled: LudoState = { ...s, rolls: s.rolls + 1 };
  const none = { seat, die, token: null, from: YARD, to: YARD, captured: 0, auto: false } as const;
  if (die === 6 && s.sixes >= 2) return pass(rolled, { ...none, skipped: "three-sixes" });
  const sixes = die === 6 ? s.sixes + 1 : 0;
  const legal = legalTokens(s.tokens[seat], die);
  if (legal.length === 0) return pass(rolled, { ...none, skipped: "no-move" });
  if (legal.length === 1) return moveToken({ ...rolled, sixes }, legal[0], die, true);
  return { ...rolled, sixes, dice: die };
}

/**
 * A rough worth for moving a pawn, so timeouts and bots play sensibly. With
 * more than 2 seats a capture is worth more the further the captured pawn had
 * got, so the bot sends back the most dangerous opponent first.
 */
export function moveScore(tokens: readonly number[][], seat: AnySeat, token: number, die: number): number {
  const seats = tokens.length;
  const from = tokens[seat][token];
  const to = target(from, die)!;
  let score = to;
  const taken = capturesOf(tokens, seat, to);
  if (taken.length) score += 100 * taken.length;
  if (seats > 2) for (const c of taken) score += tokens[c.seat][c.token];
  if (to === HOME) score += 80;
  if (from === YARD) score += 60;
  const square = loopSquare(seat, to, seats);
  if (square !== null && isSafe(square)) score += 25;
  if (to > LAST_LOOP) score += 20;
  // Leaving a safe square, or landing 1-6 squares in front of an enemy pawn, is a risk.
  const fromSquare = loopSquare(seat, from, seats);
  if (fromSquare !== null && isSafe(fromSquare)) score -= 10;
  if (square !== null && !isSafe(square)) {
    const exposed = opponents(tokens, seat).some((foe) =>
      tokens[foe].some((p) => {
        const at = loopSquare(foe, p, seats);
        if (at === null) return false;
        const gap = (square - at + LOOP) % LOOP;
        return gap >= 1 && gap <= 6;
      }),
    );
    if (exposed) score -= 30;
  }
  return score;
}

const bestToken = (tokens: readonly number[][], seat: AnySeat, die: number, legal: readonly number[]) =>
  legal.reduce((best, t) => (moveScore(tokens, seat, t, die) > moveScore(tokens, seat, best, die) ? t : best), legal[0]);

/** The seat goes out: its pawns still on the board go back to the yard, and the turn passes if it was theirs. */
function goOut(s: LudoState, seat: AnySeat): LudoState {
  const tokens = s.tokens.map((t, x) => (x === seat ? t.map((p) => (p === HOME ? HOME : YARD)) : t.slice()));
  const out = [...s.out, seat];
  const next: LudoState = { ...s, tokens, out };
  return s.turn === seat && inPlay(next).length > 1 ? passTurn(next) : next;
}

/** Pawns home, then progress made, for ranking the seats still in play. */
const homeCount = (t: readonly number[]) => t.filter((p) => p === HOME).length;
const progressOf = (t: readonly number[]) => t.reduce((sum, p) => sum + (p - YARD), 0);

/** Winner first; then seats in play by pawns home, progress, and turn order after the winner; then out seats, latest out first. */
export function placings(s: LudoState, winner: AnySeat): AnySeat[] {
  const after = (x: AnySeat) => (x - winner + s.seats) % s.seats;
  const rest = inPlay(s)
    .filter((x) => x !== winner)
    .sort((a, b) => homeCount(s.tokens[b]) - homeCount(s.tokens[a]) || progressOf(s.tokens[b]) - progressOf(s.tokens[a]) || after(a) - after(b));
  return [winner, ...rest, ...s.out.slice().reverse()];
}

function finish(s: LudoState, winner: AnySeat, reason: string): Outcome {
  return { winner, draw: false, reason, ...(s.seats > 2 ? { placings: placings(s, winner) } : {}) };
}

/** A timed-out turn counts toward the AFK rule once; the third in a row puts the seat out (4 seats only). */
function countTimeout(s: LudoState): LudoState {
  if (s.seats <= 2 || s.lapsed) return s;
  const missed = s.missed.slice();
  missed[s.turn] += 1;
  const counted = { ...s, missed, lapsed: true };
  return missed[s.turn] >= AFK_TURNS ? goOut(counted, s.turn) : counted;
}

export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export const DEFAULT_BOT_LEVEL: BotLevel = "medium";
const isBotLevel = (l: unknown): l is BotLevel => (BOT_LEVELS as readonly unknown[]).includes(l);

export const ludo: GameDef<LudoState, LudoMove, LudoView, AnySeat> = {
  id: "ludo",
  name: "Ludo",
  seats: [2, 4],

  setup: ({ seed, seats }) => ({
    seed,
    seats,
    turn: 0,
    rolls: 0,
    dice: null,
    sixes: 0,
    tokens: seatList(seats).map(() => Array(TOKENS).fill(YARD)),
    out: [],
    missed: seatList(seats).map(() => 0),
    lapsed: false,
    last: null,
  }),

  validate(s, seat, m) {
    if (isOver(s)) return "match is over";
    if (seat !== s.turn) return "not your turn";
    if (!m || typeof m !== "object") return "move must be {type: roll|move}";
    if (s.dice === null) return m.type === "roll" ? null : "roll the die first";
    if (m.type !== "move") return "pick a pawn to move";
    if (!Number.isInteger(m.token) || m.token < 0 || m.token >= TOKENS) return `token must be 0..${TOKENS - 1}`;
    return target(s.tokens[seat][m.token], s.dice) === null ? "that pawn cannot move that far" : null;
  },

  apply(s, seat, m) {
    // Any move of their own resets the seat's run of missed turns.
    const live = s.seats > 2 && (s.missed[seat] || s.lapsed) ? { ...s, missed: s.missed.map((n, x) => (x === seat ? 0 : n)), lapsed: false } : s;
    return m.type === "roll" ? roll(live) : moveToken(live, m.token, live.dice!, false);
  },

  onTimeout(state) {
    const s = countTimeout(state);
    if (s.out.length !== state.out.length) return s;
    if (s.dice === null) return roll(s);
    return moveToken(s, bestToken(s.tokens, s.turn, s.dice, legalTokens(s.tokens[s.turn], s.dice)), s.dice, false);
  },

  deadlineMs: (s) => (isOver(s) ? null : TURN_MS),

  activeSeats: (s) => (isOver(s) ? [] : [s.turn]),

  outcome(s) {
    const home = homeSeat(s);
    if (home !== undefined) return finish(s, home, "all pawns home");
    const left = inPlay(s);
    if (left.length === 1) return finish(s, left[0], "last one in play");
    return null;
  },

  view: (s, viewer) => ({
    phase: isOver(s) ? "over" : s.dice === null ? "roll" : "move",
    seats: s.seats,
    turn: s.turn,
    dice: s.dice,
    tokens: s.tokens.map((t) => t.slice()),
    out: s.out.slice(),
    missed: s.missed.slice(),
    legal: viewer === s.turn && s.dice !== null ? legalTokens(s.tokens[viewer], s.dice) : [],
    last: s.last ? { ...s.last } : null,
    rolls: s.rolls,
  }),

  botLevels: { levels: BOT_LEVELS, default: DEFAULT_BOT_LEVEL },

  bot(view, seat, rng: Rng, level?: string) {
    if (view.dice === null) return { type: "roll" };
    const legal = view.legal;
    const lv = isBotLevel(level) ? level : DEFAULT_BOT_LEVEL;
    // Search levels: expectimax for 2 seats, max-n for 4. Easy is the heuristic bot below.
    if (lv !== "easy" && legal.length > 1) {
      return { type: "move", token: (view.seats > 2 ? chooseMove4 : chooseMove)(view, seat, lv, rng) };
    }
    const best = bestToken(view.tokens, seat, view.dice, legal);
    // Now and then a bot makes a looser choice, so it can be beaten.
    const token = legal.length > 1 && rng.next() < 0.15 ? rng.pick(legal) : best;
    return { type: "move", token };
  },

  forfeit: (s, seat) => goOut(s, seat),

  outSeats: (s) => s.out,
};
