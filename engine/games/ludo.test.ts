import assert from "node:assert/strict";
import { test } from "node:test";
import { replay } from "../replay";
import { createRng } from "../rng";
import type { AnySeat } from "../types";
import { dieAt, HOME, legalTokens, loopSquare, ludo, SAFE, START, TOKENS, YARD, type LudoState } from "./ludo";

const fresh = () => ludo.setup({ seed: "ludo", seats: 2 });
const withTokens = (s: LudoState, tokens: LudoState["tokens"], extra: Partial<LudoState> = {}): LudoState => ({ ...s, tokens, ...extra });
/** A seed whose roll number `n` is `die`, found by search, so tests can steer the dice. */
function seedWith(rolls: number[]): string {
  for (let i = 0; i < 200_000; i++) {
    const seed = `ludo-${i}`;
    if (rolls.every((d, n) => dieAt(seed, n) === d)) return seed;
  }
  throw new Error(`no seed for ${rolls}`);
}

test("setup parks every pawn in the yard and rolls the same dice for the same seed", () => {
  const s = fresh();
  assert.deepEqual(s.tokens, [Array(TOKENS).fill(YARD), Array(TOKENS).fill(YARD)]);
  assert.deepEqual(ludo.setup({ seed: "ludo", seats: 2 }), s);
  const dice = Array.from({ length: 600 }, (_, n) => dieAt("ludo", n));
  assert.ok(dice.every((d) => d >= 1 && d <= 6));
  for (let face = 1; face <= 6; face++) assert.ok(dice.filter((d) => d === face).length > 60, `face ${face}`);
  assert.notEqual(dieAt("a", 0) + dieAt("a", 1) + dieAt("a", 2), 0);
});

test("a pawn needs a 6 to leave the yard, then moves exactly, and cannot overshoot home", () => {
  assert.deepEqual(legalTokens([YARD, YARD, YARD, YARD], 5), []);
  assert.deepEqual(legalTokens([YARD, 10, YARD, HOME], 6), [0, 1]);
  assert.deepEqual(legalTokens([YARD, HOME, HOME, HOME], 6), [0]);
  assert.deepEqual(legalTokens([54, 55, HOME, HOME], 2), [0]);
  assert.deepEqual(legalTokens([54, 55, HOME, HOME], 3), []);
});

test("pawns on the same spot are one choice, so a 6 with a full yard just brings one out", () => {
  assert.deepEqual(legalTokens([YARD, YARD, YARD, YARD], 6), [0]);
  assert.deepEqual(legalTokens([7, 7, 20, HOME], 2), [0, 2]);
  const s = ludo.apply({ ...fresh(), seed: seedWith([6]) }, 0, { type: "roll" });
  assert.deepEqual(s.tokens[0], [0, YARD, YARD, YARD]);
  assert.equal(s.last?.auto, true);
});

test("two pawns of one colour on a square cannot be captured; a lone pawn can", () => {
  // Seat 1 progress 10 is loop square 36, held by two pawns. Seat 0 progress 33 + 3 lands there.
  let s = withTokens({ ...fresh(), seed: seedWith([3]) }, [[33, 20, HOME, HOME], [10, 10, YARD, YARD]]);
  s = ludo.apply(s, 0, { type: "roll" });
  s = ludo.apply(s, 0, { type: "move", token: 0 });
  assert.deepEqual(s.tokens[1], [10, 10, YARD, YARD]);
  assert.equal(s.last?.captured, 0);
  assert.equal(s.turn, 1);
});

test("rejects rolling twice, moving before a roll, out of turn and bad pawns", () => {
  const s = fresh();
  assert.equal(ludo.validate(s, 1, { type: "roll" }), "not your turn");
  assert.equal(ludo.validate(s, 0, { type: "move", token: 0 }), "roll the die first");
  const pending = withTokens(s, [[10, 20, HOME, HOME], [YARD, YARD, YARD, YARD]], { dice: 3 });
  assert.equal(ludo.validate(pending, 0, { type: "roll" }), "pick a pawn to move");
  assert.equal(ludo.validate(pending, 0, { type: "move", token: 5 }), "token must be 0..3");
  assert.equal(ludo.validate(pending, 0, { type: "move", token: 1 }), null);
  const stuck = withTokens(s, [[YARD, 55, HOME, HOME], [YARD, YARD, YARD, YARD]], { dice: 3 });
  assert.equal(ludo.validate(stuck, 0, { type: "move", token: 1 }), "that pawn cannot move that far");
});

test("a roll with no legal pawn passes the turn; a roll with one legal pawn plays it", () => {
  const miss = ludo.apply({ ...fresh(), seed: seedWith([3]) }, 0, { type: "roll" });
  assert.equal(miss.turn, 1);
  assert.equal(miss.last?.skipped, "no-move");
  assert.equal(miss.dice, null);

  const six = ludo.apply(withTokens({ ...fresh(), seed: seedWith([6]) }, [[YARD, HOME, HOME, HOME], [YARD, YARD, YARD, YARD]]), 0, { type: "roll" });
  assert.deepEqual(six.tokens[0], [0, HOME, HOME, HOME]);
  assert.equal(six.last?.auto, true);
  assert.equal(six.turn, 0, "a 6 rolls again");

  const two = withTokens({ ...fresh(), seed: seedWith([3]) }, [[5, 9, HOME, HOME], [YARD, YARD, YARD, YARD]]);
  const choice = ludo.apply(two, 0, { type: "roll" });
  assert.equal(choice.dice, 3);
  assert.equal(choice.turn, 0);
  assert.deepEqual(ludo.view(choice, 0).legal, [0, 1]);
  assert.deepEqual(ludo.view(choice, 1).legal, []);
  const moved = ludo.apply(choice, 0, { type: "move", token: 1 });
  assert.deepEqual(moved.tokens[0], [5, 12, HOME, HOME]);
  assert.equal(moved.turn, 1);
});

test("landing on a lone enemy pawn captures it and earns another roll; safe squares protect", () => {
  // Seat 1 progress 10 is loop square 36. Seat 0 progress 33 + 3 lands there.
  let s = withTokens({ ...fresh(), seed: seedWith([3]) }, [[33, 20, HOME, HOME], [10, YARD, YARD, YARD]]);
  s = ludo.apply(s, 0, { type: "roll" });
  s = ludo.apply(s, 0, { type: "move", token: 0 });
  assert.deepEqual(s.tokens[1], [YARD, YARD, YARD, YARD]);
  assert.equal(s.last?.captured, 1);
  assert.equal(s.turn, 0);

  // Square 34 is a star: seat 1 progress 8. Seat 0 progress 30 + 4 lands there, no capture.
  assert.ok(SAFE.includes(34));
  let safe = withTokens({ ...fresh(), seed: seedWith([4]) }, [[30, 20, HOME, HOME], [8, YARD, YARD, YARD]]);
  safe = ludo.apply(safe, 0, { type: "roll" });
  safe = ludo.apply(safe, 0, { type: "move", token: 0 });
  assert.deepEqual(safe.tokens[1], [8, YARD, YARD, YARD]);
  assert.equal(safe.turn, 1);
});

test("pawns in the home lane or the yard cannot be captured", () => {
  assert.equal(loopSquare(0, 51), null);
  assert.equal(loopSquare(1, YARD), null);
  assert.equal(loopSquare(1, 0), START[1]);
  assert.equal(loopSquare(1, 30), (26 + 30) % 52);
});

test("three sixes in a row lose the turn", () => {
  const seed = seedWith([6, 6, 6]);
  let s = withTokens({ ...fresh(), seed }, [[10, 20, HOME, HOME], [YARD, YARD, YARD, YARD]]);
  for (let i = 0; i < 3; i++) {
    s = ludo.apply(s, 0, { type: "roll" });
    if (i < 2) { assert.equal(s.dice, 6); s = ludo.apply(s, 0, { type: "move", token: 0 }); assert.equal(s.turn, 0); }
  }
  assert.equal(s.last?.skipped, "three-sixes");
  assert.equal(s.turn, 1);
  assert.equal(s.dice, null);
  assert.equal(s.sixes, 0);
});

test("bringing the last pawn home wins and ends the match", () => {
  let s = withTokens({ ...fresh(), seed: seedWith([2]) }, [[HOME, HOME, HOME, 54], [YARD, YARD, YARD, YARD]]);
  s = ludo.apply(s, 0, { type: "roll" });
  assert.deepEqual(s.tokens[0], [HOME, HOME, HOME, HOME]);
  assert.deepEqual(ludo.outcome(s), { winner: 0, draw: false, reason: "all pawns home" });
  assert.equal(ludo.validate(s, 0, { type: "roll" }), "match is over");
  assert.deepEqual(ludo.activeSeats(s), []);
  assert.equal(ludo.deadlineMs(s), null);
  assert.equal(ludo.view(s, 0).phase, "over");
});

test("timeouts roll the die, then move the best pawn", () => {
  const s = withTokens({ ...fresh(), seed: seedWith([3]) }, [[5, 9, HOME, HOME], [YARD, YARD, YARD, YARD]]);
  const rolled = ludo.onTimeout(s, createRng("t"));
  assert.equal(rolled.dice, 3);
  const moved = ludo.onTimeout(rolled, createRng("t"));
  assert.equal(moved.dice, null);
  assert.equal(moved.tokens[0].reduce((a, b) => a + b), 5 + 9 + 3 + 2 * HOME);
});

test("views never carry the seed", () => {
  const s = fresh();
  for (const viewer of [0, 1, "spectator"] as const) assert.ok(!JSON.stringify(ludo.view(s, viewer)).includes(s.seed));
});

test("bots finish whole matches, and the log replays to the same end", () => {
  for (const seed of ["b1", "b2", "b3", "b4", "b5"]) {
    let s = ludo.setup({ seed, seats: 2 });
    const log: { t: number; seat: AnySeat; move: unknown }[] = [];
    const rng = createRng(`${seed}:bots`);
    while (!ludo.outcome(s)) {
      assert.ok(log.length < 3000, "a match should not run on forever");
      const seat = s.turn;
      const move = ludo.bot(ludo.view(s, seat), seat, rng);
      assert.equal(ludo.validate(s, seat, move), null);
      s = ludo.apply(s, seat, move);
      log.push({ t: log.length, seat, move });
    }
    const replayed = replay(ludo, seed, log);
    assert.deepEqual(replayed.state, s);
    assert.deepEqual(replayed.outcome, ludo.outcome(s));
  }
});
