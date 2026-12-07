// A level backed by a trained net stamps the net's hash into the match record.
import assert from "node:assert/strict";
import { test } from "node:test";
import { firstToThree } from "../../engine/games/firstToThree";
import { createApp } from "./app";
import { FakeClock } from "./clock";
import { MemoryStore } from "./store";

test("MatchRecord.policyId comes from the game's botPolicyId and is absent otherwise", () => {
  const { matches, identity } = createApp({ store: new MemoryStore(), clock: new FakeClock() });
  const user = identity.signup("PolicyTester");
  const net = { ...firstToThree, id: "net-game", botLevels: { levels: ["plain", "net"], default: "plain" }, botPolicyId: (l: string) => (l === "net" ? "net-game-net:abc123" : undefined) };
  for (const [level, want] of [["net", "net-game-net:abc123"], ["plain", undefined]] as const) {
    const m = matches.create({ game: net, players: [user.profile.id, "bot"], botSeat: 1, botLevel: level });
    m.cur = { ...m.cur, outcome: { winner: 0, draw: false, reason: "test" } };
    m.endedAt = 1;
    const rec = matches.record(m)!;
    assert.equal(rec.botLevel, level);
    assert.equal(rec.policyId, want);
    assert.equal("policyId" in rec, want !== undefined);
  }
});
