// Ludo: a two-player race round the board. Each seat has four pawns that start
// in the yard, need a 6 to come out, run once round the 52-square loop, climb
// their own 5-square home lane and stop on the centre square. First to bring
// all four pawns home wins.
//
// Dice come from the match seed (roll n = hash of seed and n), so a replay of
// the log rolls the same numbers. The seed stays out of every view, so the next
// roll cannot be known before it is made.

import { createRng } from "../rng";
import type { GameDef, Rng, Seat } from "../types";

export const TURN_MS = 30_000;
/** Pawns per seat. */
export const TOKENS = 4;
/** Squares on the shared loop. */
export const LOOP = 52;
/** Where each seat's pawns enter the loop: opposite corners. */
export const START: readonly [number, number] = [0, 26];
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

export type LudoMove = { type: "roll" } | { type: "move"; token: number };

export interface LudoLast {
  seat: Seat;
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
  turn: Seat;
  /** Dice rolled so far; the next die is number `rolls`. */
  rolls: number;
  /** A die rolled and waiting for the seat to pick a pawn. */
  dice: number | null;
  /** Sixes rolled in a row by the seat on turn. */
  sixes: number;
  tokens: [number[], number[]];
  last: LudoLast | null;
}

export interface LudoView {
  phase: "roll" | "move" | "over";
  turn: Seat;
  /** The die waiting for a pawn to be picked. */
  dice: number | null;
  tokens: [number[], number[]];
  /** Pawns the viewer could move now; empty unless it is their turn to pick. */
  legal: number[];
  last: LudoLast | null;
  rolls: number;
}

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** The loop square a pawn stands on, or null in the yard, the lane or at home. */
export function loopSquare(seat: Seat, progress: number): number | null {
  return progress >= 0 && progress <= LAST_LOOP ? (START[seat] + progress) % LOOP : null;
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
const isOver = (s: LudoState) => isHome(s.tokens[0]) || isHome(s.tokens[1]);

/** The opposing pawns a move to `to` would capture: a lone pawn on an unsafe square, never a pair. */
export function capturedAt(tokens: readonly [number[], number[]], seat: Seat, to: number): number[] {
  const square = loopSquare(seat, to);
  if (square === null || isSafe(square)) return [];
  const foes = tokens[other(seat)].flatMap((p, i) => (loopSquare(other(seat), p) === square ? [i] : []));
  return foes.length === 1 ? foes : [];
}

/** How many opposing pawns a move to `to` would capture. */
export const capturesAt = (tokens: readonly [number[], number[]], seat: Seat, to: number): number =>
  capturedAt(tokens, seat, to).length;

function pass(s: LudoState, last: LudoLast): LudoState {
  return { ...s, turn: other(s.turn), dice: null, sixes: 0, last };
}

/** Move one pawn by the pending die and work out who rolls next. */
function moveToken(s: LudoState, token: number, die: number, auto: boolean): LudoState {
  const seat = s.turn;
  const from = s.tokens[seat][token];
  const to = target(from, die)!;
  const mine = s.tokens[seat].slice();
  mine[token] = to;
  const theirs = s.tokens[other(seat)].slice();
  const taken = capturedAt(s.tokens, seat, to);
  taken.forEach((i) => { theirs[i] = YARD; });
  const captured = taken.length;
  const tokens: [number[], number[]] = seat === 0 ? [mine, theirs] : [theirs, mine];
  const last: LudoLast = { seat, die, token, from, to, captured, auto, skipped: null };
  const next: LudoState = { ...s, tokens, dice: null, last };
  const again = die === 6 || captured > 0 || to === HOME;
  return again && !isOver(next) ? next : { ...next, turn: other(seat), sixes: 0 };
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

/** A rough worth for moving a pawn, so timeouts and bots play sensibly. */
export function moveScore(tokens: readonly [number[], number[]], seat: Seat, token: number, die: number): number {
  const from = tokens[seat][token];
  const to = target(from, die)!;
  let score = to;
  const captured = capturesAt(tokens, seat, to);
  if (captured) score += 100 * captured;
  if (to === HOME) score += 80;
  if (from === YARD) score += 60;
  const square = loopSquare(seat, to);
  if (square !== null && isSafe(square)) score += 25;
  if (to > LAST_LOOP) score += 20;
  // Leaving a safe square, or landing 1-6 squares in front of an enemy pawn, is a risk.
  const fromSquare = loopSquare(seat, from);
  if (fromSquare !== null && isSafe(fromSquare)) score -= 10;
  if (square !== null && !isSafe(square)) {
    const exposed = tokens[other(seat)].some((p) => {
      const at = loopSquare(other(seat), p);
      if (at === null) return false;
      const gap = (square - at + LOOP) % LOOP;
      return gap >= 1 && gap <= 6;
    });
    if (exposed) score -= 30;
  }
  return score;
}

const bestToken = (tokens: readonly [number[], number[]], seat: Seat, die: number, legal: readonly number[]) =>
  legal.reduce((best, t) => (moveScore(tokens, seat, t, die) > moveScore(tokens, seat, best, die) ? t : best), legal[0]);

export const ludo: GameDef<LudoState, LudoMove, LudoView> = {
  id: "ludo",
  name: "Ludo",

  setup: ({ seed }) => ({
    seed,
    turn: 0,
    rolls: 0,
    dice: null,
    sixes: 0,
    tokens: [Array(TOKENS).fill(YARD), Array(TOKENS).fill(YARD)],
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

  apply: (s, seat, m) => (m.type === "roll" ? roll(s) : moveToken(s, m.token, s.dice!, false)),

  onTimeout(s) {
    if (s.dice === null) return roll(s);
    return moveToken(s, bestToken(s.tokens, s.turn, s.dice, legalTokens(s.tokens[s.turn], s.dice)), s.dice, false);
  },

  deadlineMs: (s) => (isOver(s) ? null : TURN_MS),

  activeSeats: (s) => (isOver(s) ? [] : [s.turn]),

  outcome(s) {
    if (!isOver(s)) return null;
    return { winner: isHome(s.tokens[0]) ? 0 : 1, draw: false, reason: "all pawns home" };
  },

  view: (s, viewer) => ({
    phase: isOver(s) ? "over" : s.dice === null ? "roll" : "move",
    turn: s.turn,
    dice: s.dice,
    tokens: [s.tokens[0].slice(), s.tokens[1].slice()],
    legal: viewer === s.turn && s.dice !== null ? legalTokens(s.tokens[viewer], s.dice) : [],
    last: s.last ? { ...s.last } : null,
    rolls: s.rolls,
  }),

  bot(view, seat, rng: Rng) {
    if (view.dice === null) return { type: "roll" };
    const legal = view.legal;
    const best = bestToken(view.tokens, seat, view.dice, legal);
    // Now and then a bot makes a looser choice, so it can be beaten.
    const token = legal.length > 1 && rng.next() < 0.15 ? rng.pick(legal) : best;
    return { type: "move", token };
  },
};
