import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "@/engine/ledger";
import { commitIndex, summarize } from "./BlockRow";

const block = (kind: string, payload: unknown) => ({ index: 1, kind, payload, ts: 0, hash: "h", prev: "p" }) as unknown as Block;
const names = { a: "Abebe", b: "Sara", c: "Hana", d: "Dawit" };

test("a 4-player result block reads winner, game and player count", () => {
  const commits = commitIndex([block("commit", { matchId: "m1", gameId: "ludo", players: ["a", "b", "c", "d"] })]);
  assert.equal(summarize(block("result", { matchId: "m1", winner: 2 }), commits, names), "Hana won · Ludo · 4 players");
});

test("a 2-player result block is unchanged", () => {
  const commits = commitIndex([block("commit", { matchId: "m2", gameId: "gebeta", players: ["a", "b"] })]);
  assert.equal(summarize(block("result", { matchId: "m2", winner: 0 }), commits, names), "Abebe beat Sara · Gebeta");
});
