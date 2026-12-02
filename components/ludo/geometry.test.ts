import assert from "node:assert/strict";
import { test } from "node:test";
import { HOME, LOOP, START, YARD } from "@/engine/games/ludo";
import { LANE, LOOP_SQUARES, pathBetween, spot } from "./geometry";

const key = (p: { c: number; r: number }) => `${p.c},${p.r}`;

test("the loop is 52 distinct squares, each next to the last (inner corners are diagonal)", () => {
  assert.equal(LOOP_SQUARES.length, LOOP);
  assert.equal(new Set(LOOP_SQUARES.map(key)).size, LOOP);
  let diagonal = 0;
  LOOP_SQUARES.forEach((p, i) => {
    const q = LOOP_SQUARES[(i + 1) % LOOP];
    assert.equal(Math.max(Math.abs(p.c - q.c), Math.abs(p.r - q.r)), 1, `square ${i} to ${(i + 1) % LOOP}`);
    if (p.c !== q.c && p.r !== q.r) diagonal++;
  });
  assert.equal(diagonal, 4);
});

test("pawns enter beside their yard and the lane leads to the centre", () => {
  assert.deepEqual(LOOP_SQUARES[START[0]], { c: 1, r: 6 });
  assert.deepEqual(LOOP_SQUARES[START[1]], { c: 13, r: 8 });
  // The last loop square is next to the first lane square.
  for (const seat of [0, 1] as const) {
    const last = spot(seat, 0, 50), first = spot(seat, 0, 51);
    assert.equal(Math.abs(last.c - first.c) + Math.abs(last.r - first.r), 1);
    assert.ok(LANE[seat].every((p) => !LOOP_SQUARES.some((q) => key(q) === key(p))));
  }
  assert.ok(spot(0, 0, HOME).c < 7.5 && spot(1, 0, HOME).c > 7.5);
});

test("pawns in the yard have their own spots", () => {
  assert.notDeepEqual(spot(0, 0, YARD), spot(0, 1, YARD));
});

test("a pawn walks square by square, but a captured one jumps home", () => {
  assert.deepEqual(pathBetween(YARD, 0), [0]);
  assert.deepEqual(pathBetween(3, 6), [4, 5, 6]);
  assert.deepEqual(pathBetween(30, YARD), [YARD]);
  assert.deepEqual(pathBetween(4, 4), []);
});
