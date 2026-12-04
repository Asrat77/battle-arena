import assert from "node:assert/strict";
import { test } from "node:test";
import { MATCH_CSV_COLUMNS, matchResult } from "./matches";

const p = (id: string) => ({ profileId: id, name: id.toUpperCase(), username: null, bot: false });
const four = { players: ["a", "b", "c", "d"].map(p), outcome: { winner: 2 as const, draw: false, reason: "all four pawns home", placings: [2 as const, 0 as const, 3 as const, 1 as const] } };

test("a 4-player result names the winner", () => {
  assert.equal(matchResult(four as never).label, "C won");
});

test("a 4-player abandon says everyone left", () => {
  const r = matchResult({ ...four, outcome: { winner: null, draw: true, reason: "abandoned" } } as never);
  assert.equal(r.kind, "aborted");
  assert.equal(r.reason, "Everyone else left");
});

test("CSV has player 3 and 4 columns, empty for 2-player matches", () => {
  const col = (h: string) => MATCH_CSV_COLUMNS.find((c) => c.header === h)!;
  assert.equal(col("player 3").value(four as never), "C");
  assert.equal(col("player 4 id").value(four as never), "d");
  const two = { players: [p("a"), p("b")], outcome: { winner: 0, draw: false, reason: "x" } };
  assert.equal(col("player 3").value(two as never), "");
  assert.equal(col("player 4 id").value(two as never), "");
  assert.equal(col("player 1").value(two as never), "A");
});
