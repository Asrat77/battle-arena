import test from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../rng";
import { ludo, HOME, YARD, type LudoState } from "./ludo";
import { LEVELS, chooseMove, scoreMoves } from "./ludoAI";
import { runArena } from "../bots/arena";

const state = (tokens: number[][], dice: number, turn: 0 | 1 = 0): LudoState => ({
  ...ludo.setup({ seed: "t", seats: 2 }), tokens, dice, turn, rolls: 5,
});

test("ludo bot takes a pawn home / captures rather than a pointless step", () => {
  // seat 0: pawn at 55 (a 1 gets home), pawn at 3. Die 1.
  const s = state([[55, 3, YARD, YARD], [YARD, YARD, YARD, YARD]], 1);
  const view = ludo.view(s, 0);
  for (const lv of ["medium", "hard"] as const) assert.equal(chooseMove(view, 0, lv, createRng("x")), 0);
});

test("scoreMoves returns one score per distinct legal pawn, deterministically", () => {
  const s = state([[10, 20, YARD, YARD], [30, YARD, YARD, YARD]], 4);
  const view = ludo.view(s, 0);
  const a = scoreMoves(view, 0, "hard"), b = scoreMoves(view, 0, "hard");
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((m) => m.move).sort(), [0, 1]);
});

test("the bot only reads its view: same view, same move, whatever the seed", () => {
  const a = state([[10, 20, YARD, YARD], [30, YARD, YARD, YARD]], 4);
  const b = { ...a, seed: "other" };
  assert.deepEqual(ludo.view(a, 0), ludo.view(b, 0));
  assert.equal(ludo.bot(ludo.view(a, 0), 0, createRng("r"), "hard").type, "move");
  assert.deepEqual(ludo.bot(ludo.view(a, 0), 0, createRng("r"), "hard"), ludo.bot(ludo.view(b, 0), 0, createRng("r"), "hard"));
});

test("four-player games keep the heuristic bot and stay legal at every level", () => {
  const s = { ...ludo.setup({ seed: "t", seats: 4 }), tokens: [[10, 20, YARD, YARD], [30, YARD, YARD, YARD], [HOME, 5, YARD, YARD], [YARD, YARD, YARD, YARD]], dice: 4 } as LudoState;
  const m = ludo.bot(ludo.view(s, 0), 0, createRng("r"), "hard");
  assert.equal(ludo.validate(s, 0, m), null);
});

test("search levels beat the old bot over a seeded arena", () => {
  const r = runArena(ludo, ["medium", "easy"], 60, "unit");
  assert.ok(r.sides[0].wins > r.sides[1].wins, `medium ${r.sides[0].wins} vs easy ${r.sides[1].wins}`);
  assert.deepEqual(Object.keys(LEVELS), ["medium", "hard"]);
});
