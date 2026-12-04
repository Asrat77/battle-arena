import assert from "node:assert/strict";
import { test } from "node:test";
import { matchRows } from "./adminActivity";

const ref = (profileId: string, name: string) => ({ profileId, name, username: null, bot: false });

test("a 4-player match reads 'won Ludo against B, C, D'", () => {
  const [row] = matchRows([
    {
      matchId: "m1", gameId: "ludo", gameName: "Ludo", bot: false, startedAt: 0, endedAt: 1, durationMs: 1, moves: 1, stake: null, status: "recorded",
      players: [ref("a", "Abebe"), ref("b", "Sara"), ref("c", "Hana"), ref("d", "Dawit")],
      outcome: { winner: 0, draw: false, reason: "all four pawns home", placings: [0, 2, 1, 3] },
    } as never,
  ]);
  assert.equal(row.title, "Abebe won Ludo against Sara, Hana, Dawit");
});
