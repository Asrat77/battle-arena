import assert from "node:assert/strict";
import { test } from "node:test";
import { othersOf, ordinal, resultLabel, versusText } from "./matchWords";

const two = { players: ["a", "b"], outcome: { winner: 0 as const, draw: false, reason: "x" } };
const four = { players: ["a", "b", "c", "d"], outcome: { winner: 2 as const, draw: false, reason: "x", placings: [2, 0, 3, 1] as (0 | 1 | 2 | 3)[] } };
const name = (id: string) => id.toUpperCase();

test("2-player wording is unchanged", () => {
  assert.equal(resultLabel(two, "a"), "Won");
  assert.equal(resultLabel(two, "b"), "Lost");
  assert.equal(resultLabel({ ...two, outcome: { winner: null, draw: true, reason: "x" } }, "a"), "Draw");
  assert.equal(versusText(two, "a", name), "vs B");
});

test("4-player wording gives the place and every co-player", () => {
  assert.equal(resultLabel(four, "c"), "1st");
  assert.equal(resultLabel(four, "a"), "2nd");
  assert.equal(resultLabel(four, "d"), "3rd");
  assert.equal(resultLabel(four, "b"), "4th");
  assert.equal(versusText(four, "a", name), "with B, C and D");
  assert.deepEqual(othersOf(four, "a"), ["b", "c", "d"]);
  assert.equal(ordinal(5), "5th");
});
