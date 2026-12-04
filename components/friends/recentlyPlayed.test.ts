import assert from "node:assert/strict";
import { test } from "node:test";
import type { MatchSummary } from "@/lib/api";
import { recentOpponents } from "./RecentlyPlayed";

const m = (id: string, players: string[], endedAt: number) => ({ matchId: id, gameId: "ludo", players, endedAt, bot: false, outcome: { winner: 0, draw: false, reason: "x" }, status: "recorded", resultIndex: null }) as unknown as MatchSummary;

test("every human co-player of a 4-player match counts, bots do not", () => {
  const list = recentOpponents([m("1", ["me", "a", "bot", "c"], 5), m("2", ["a", "me"], 3)], "me");
  assert.deepEqual(list.map((o) => o.profileId), ["a", "c"]);
});
