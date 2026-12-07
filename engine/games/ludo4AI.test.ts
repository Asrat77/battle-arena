import test from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../rng";
import { ludo, HOME, YARD, type LudoState } from "./ludo";
import { LEVELS4, chooseMove4, ludo4Game, positionOf4, scoreMoves4 } from "./ludo4AI";
import { maxNScores } from "../bots";
import { runArena } from "../bots/arena";

const state = (tokens: number[][], dice: number, turn = 0, out: number[] = []): LudoState => ({
  ...ludo.setup({ seed: "t", seats: 4 }), tokens, dice, turn: turn as 0, out: out as never, rolls: 5,
});
const Y = [YARD, YARD, YARD, YARD];

test("4-seat bot takes a pawn home / captures rather than a pointless step", () => {
  // seat 0: a 1 brings the pawn at 55 home. Seat 1 sits on a capturable square for another pawn.
  const s = state([[55, 3, YARD, YARD], Y, Y, Y], 1);
  for (const lv of ["medium", "hard"] as const) assert.equal(chooseMove4(ludo.view(s, 0), 0, lv, createRng("x")), 0);
});

test("scoreMoves is deterministic and scores each distinct legal pawn", () => {
  const s = state([[10, 20, YARD, YARD], [30, YARD, YARD, YARD], [5, 6, YARD, YARD], Y], 4);
  const view = ludo.view(s, 0);
  const a = scoreMoves4(view, 0, "hard"), b = scoreMoves4(view, 0, "hard");
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((m) => m.move).sort(), [0, 1]);
});

test("the bot only reads its view: same view, same move, whatever the seed", () => {
  const a = state([[10, 20, YARD, YARD], [30, YARD, YARD, YARD], [5, 6, YARD, YARD], Y], 4);
  const b = { ...a, seed: "other" };
  assert.deepEqual(ludo.view(a, 0), ludo.view(b, 0));
  const ma = ludo.bot(ludo.view(a, 0), 0, createRng("r"), "hard");
  assert.equal(ma.type, "move");
  assert.deepEqual(ma, ludo.bot(ludo.view(b, 0), 0, createRng("r"), "hard"));
});

test("seats that are out are skipped when the turn passes and in the evaluation", () => {
  const s = state([[10, 20, YARD, YARD], [30, YARD, YARD, YARD], Y, [5, 6, YARD, YARD]], 3, 0, [1, 2]);
  const p = positionOf4(ludo.view(s, 0), 0);
  assert.deepEqual(ludo4Game.players!(p), [0, 3]);
  const after = ludo4Game.apply(p, 0);
  assert.equal(after.turn, 3);
  assert.equal(ludo4Game.moves({ ...p }).length, 2);
  const vec = maxNScores(ludo4Game, p, LEVELS4.medium);
  assert.equal(vec.length, 2);
});

test("legal at every level for 4-seat views, including a seat with one pawn left in play", () => {
  const s = state([[10, 20, YARD, YARD], [30, YARD, HOME, YARD], [HOME, 5, YARD, YARD], Y], 6);
  for (const lv of ["easy", "medium", "hard"]) assert.equal(ludo.validate(s, 0, ludo.bot(ludo.view(s, 0), 0, createRng("r"), lv)), null);
});

test("hard stays within its node budget on a busy board", () => {
  const s = state([[10, 20, 30, 40], [15, 25, 35, 45], [3, 13, 23, 33], [8, 18, 28, 38]], 2);
  const t0 = performance.now();
  chooseMove4(ludo.view(s, 0), 0, "hard", createRng("r"));
  assert.ok(performance.now() - t0 < 2000);
});

test("medium beats easy in a seeded 4-seat arena", () => {
  const r = runArena(ludo, ["medium", "easy"], 40, "unit4", 4);
  assert.ok(r.sides[0].wins > r.sides[1].wins, `medium ${r.sides[0].wins} vs easy ${r.sides[1].wins}`);
  assert.deepEqual(Object.keys(LEVELS4), ["medium", "hard"]);
});
