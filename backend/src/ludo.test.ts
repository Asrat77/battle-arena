import assert from "node:assert/strict";
import { test } from "node:test";
import { createRng } from "../../engine/rng";
import { ludo, type LudoState } from "../../engine/games/ludo";
import { verifyMatch } from "../../engine/verify";
import { createApp } from "./app";
import { FakeClock } from "./clock";
import { MemoryStore } from "./store";

test("a bot-played match runs to the end, records once and verifies", async () => {
  const clock = new FakeClock();
  const app = createApp({ store: new MemoryStore(), clock, ledger: { blockTimeMs: 5 } });
  const players: [string, string] = [app.identity.signup("Alice").profile.id, app.identity.signup("Bob").profile.id];
  const m = app.matches.create({ game: ludo, players });
  const state = () => m.cur.state as LudoState;
  try {
    const rng = createRng("ludo-e2e");
    for (let i = 0; !m.cur.outcome; i++) {
      assert.ok(i < 2000, "match should end");
      const seat = state().turn as 0 | 1;
      const move = ludo.bot(ludo.view(state(), seat), seat, rng);
      assert.equal(app.matches.move(players[seat], m.id, move), null);
    }
    assert.equal(m.cur.outcome.reason, "all pawns home");
    // The view never carries the seed, so the next die cannot be read.
    assert.ok(!JSON.stringify(ludo.view(state(), 0)).includes(state().seed));
    app.ledger.flush();
    await new Promise((resolve) => setImmediate(resolve));
    const stored = app.recorder.get(m.id)!;
    assert.equal(stored.status, "recorded");
    const checks = verifyMatch({ record: stored.record, blocks: app.ledger.blocks(), publicKey: app.ledger.publicKey });
    assert.equal(checks.ok, true, JSON.stringify(checks));
    assert.equal(app.rewards.player(players[0]).history.filter((h) => h.matchId === m.id).length, 1);
  } finally { app.ledger.flush(); app.io.close(); }
});
