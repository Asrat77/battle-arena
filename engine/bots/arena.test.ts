import { test } from "node:test";
import assert from "node:assert/strict";
import { getGame } from "../registry";
import { runArena, formatResult } from "./arena";

const game = (id: string) => {
  const g = getGame(id);
  assert.ok(g, id);
  return g;
};

test("arena is reproducible for the same seed", () => {
  const strip = (r: ReturnType<typeof runArena>) => r.sides.map((s) => [s.level, s.wins, s.moves]);
  const a = runArena(game("gebeta"), ["easy", "medium"], 4, "t");
  const b = runArena(game("gebeta"), ["easy", "medium"], 4, "t");
  assert.deepEqual(strip(a), strip(b));
  assert.equal(a.sides[0].wins + a.sides[1].wins + a.draws, 4);
});

test("gebeta hard beats easy", () => {
  const r = runArena(game("gebeta"), ["easy", "hard"], 6, "t");
  assert.ok(r.sides[1].wins > r.sides[0].wins, formatResult(r));
});

test("every game plays to the end against the timeout baseline", () => {
  for (const id of ["crack-the-code", "gebeta", "tic-tac-toe", "dots-and-boxes", "bingo", "battleship", "ludo"]) {
    const r = runArena(game(id), ["bot", "idle"], 2, "t");
    assert.equal(r.capped, 0, id);
  }
});

test("four-seat ludo runs", () => {
  const r = runArena(game("ludo"), ["bot", "idle"], 2, "t", 4);
  assert.equal(r.capped, 0);
});

test("same level on both sides gets distinct labels", () => {
  const r = runArena(game("gebeta"), ["easy", "easy"], 2, "t");
  assert.deepEqual(r.sides.map((s) => s.label), ["easy#1", "easy#2"]);
});
