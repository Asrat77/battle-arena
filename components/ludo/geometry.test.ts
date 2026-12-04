import assert from "node:assert/strict";
import { test } from "node:test";
import { HOME, LOOP, START, YARD } from "@/engine/games/ludo";
import type { AnySeat } from "@/engine/types";
import { GRID, LANE, LOOP_SQUARES, pathBetween, quarterOf, rotation, spot, turnPt } from "./geometry";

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
    assert.ok(LANE[quarterOf(2, seat)].every((p) => !LOOP_SQUARES.some((q) => key(q) === key(p))));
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

const FOUR = [0, 1, 2, 3] as const;
const inside = (p: { c: number; r: number }) => p.c >= 0 && p.c <= GRID && p.r >= 0 && p.r <= GRID;

test("with four seats every progress value of every seat lands on the board, for every viewer", () => {
  for (const turns of [0, 1, 2, 3]) for (const seat of FOUR) for (let t = 0; t < 4; t++) {
    for (let progress = YARD; progress <= HOME; progress++) assert.ok(inside(spot(seat, t, progress, 4, turns)), `seat ${seat} progress ${progress}`);
  }
});

test("each seat's lane is its own: no overlap with the loop or another lane, and it joins the loop", () => {
  const seen = new Set(LOOP_SQUARES.map(key));
  for (const seat of FOUR) {
    for (const p of LANE[seat]) { assert.ok(!seen.has(key(p)), `lane ${seat} ${key(p)}`); seen.add(key(p)); }
    const last = spot(seat, 0, 50, 4), first = spot(seat, 0, 51, 4);
    assert.equal(Math.abs(last.c - first.c) + Math.abs(last.r - first.r), 1, `seat ${seat} lane joins the loop`);
    const end = spot(seat, 0, 55, 4), home = spot(seat, 0, HOME, 4);
    assert.ok(Math.hypot(end.c - 7.5, end.r - 7.5) < 3 && Math.hypot(home.c - 7.5, home.r - 7.5) < 1.5);
  }
});

test("seat starts sit on the loop one quarter apart and the four yards are distinct corners", () => {
  const starts = FOUR.map((s) => key(spot(s, 0, 0, 4)));
  assert.equal(new Set(starts).size, 4);
  assert.deepEqual(spot(1, 0, 0, 4), { c: 8.5, r: 1.5 });
  const yards = FOUR.map((s) => spot(s, 0, YARD, 4));
  assert.ok(yards[0].c < 7.5 && yards[0].r < 7.5 && yards[1].c > 7.5 && yards[1].r < 7.5);
  assert.ok(yards[2].c > 7.5 && yards[2].r > 7.5 && yards[3].c < 7.5 && yards[3].r > 7.5);
  for (const s of FOUR) assert.equal(new Set([0, 1, 2, 3].map((t) => key(spot(s, t, YARD, 4)))).size, 4);
});

test("the viewer's yard is bottom-left, spectators see seat 0 there, two seats are never turned", () => {
  for (const seat of FOUR) {
    const y = spot(seat, 0, YARD, 4, rotation(seat, 4));
    assert.ok(y.c < 7.5 && y.r > 7.5, `seat ${seat} sits bottom-left`);
  }
  const spec = spot(0, 0, YARD, 4, rotation("spectator", 4));
  assert.ok(spec.c < 7.5 && spec.r > 7.5);
  for (const viewer of [0, 1, "spectator"] as const) assert.equal(rotation(viewer, 2), 0);
  assert.equal(rotation(2 as AnySeat, 4), 1);
});

test("turning a point four times brings it back", () => {
  const p = { c: 3.5, r: 9.25 };
  assert.deepEqual(turnPt(turnPt(turnPt(turnPt(p, 1), 1), 1), 1), p);
  assert.deepEqual(turnPt(p, 4), p);
  assert.deepEqual(turnPt(p, -1), turnPt(p, 3));
});
