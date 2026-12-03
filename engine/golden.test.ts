// Golden records: one full bot-vs-bot match of every registered game, saved
// as JSON. Replaying each must give the same outcome and result hash, so an
// engine change cannot quietly change how a stored 2-player record replays.
// Regenerate (only when a game's rules change on purpose): GOLDEN_WRITE=1 npm test -- engine/golden.test.ts

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { resultHash } from "./record";
import { listGames, getGame } from "./registry";
import { initial, replay, step } from "./replay";
import { createRng } from "./rng";
import type { AnyGame, LogEntry, MatchRecord, Outcome, Rng, Seat } from "./types";

const FILE = join(__dirname, "fixtures", "golden-2p.json");
const PLAYERS = ["0xgolden-a", "0xgolden-b"];
const MAX_ENTRIES = 5_000;

interface Golden {
  gameId: string;
  seed: string;
  players: string[];
  log: LogEntry[];
  outcome: Outcome;
  resultHash: string;
}

const toRecord = (g: Omit<Golden, "resultHash">): MatchRecord => ({
  matchId: `golden-${g.gameId}`,
  gameId: g.gameId,
  players: g.players as MatchRecord["players"],
  bot: true,
  seed: g.seed,
  log: g.log,
  outcome: g.outcome,
  startedAt: 0,
  endedAt: g.log.length,
});

/** Bot on both seats, each with its own rng stream; a bot move that is refused becomes a timeout. */
function play(game: AnyGame, seed: string): Golden {
  const rngs: Rng[] = [createRng(`${seed}:bot:0`), createRng(`${seed}:bot:1`)];
  let cur = initial(game, seed);
  const log: LogEntry[] = [];
  while (!cur.outcome) {
    assert.ok(log.length < MAX_ENTRIES, `${game.id} did not finish`);
    const seat = game.activeSeats(cur.state)[0] as Seat | undefined;
    let entry: LogEntry = { t: log.length, seat: "system", move: { type: "timeout" } };
    if (seat !== undefined) {
      const move = game.bot(game.view(cur.state, seat), seat, rngs[seat]);
      if (game.validate(cur.state, seat, move) === null) entry = { t: log.length, seat, move };
    }
    cur = step(game, seed, cur, entry, log.length);
    log.push(entry);
  }
  const g = { gameId: game.id, seed: `golden-${game.id}`, players: PLAYERS, log, outcome: cur.outcome };
  return { ...g, resultHash: resultHash(toRecord(g)) };
}

if (process.env.GOLDEN_WRITE === "1") {
  const all = listGames().map((game) => play(game, `golden-${game.id}`));
  writeFileSync(FILE, JSON.stringify(all, null, 1) + "\n");
}

const fixtures: Golden[] = JSON.parse(readFileSync(FILE, "utf8"));

test("the golden fixture covers every registered game", () => {
  assert.deepEqual(fixtures.map((f) => f.gameId).sort(), listGames().map((g) => g.id).sort());
});

for (const f of fixtures) {
  test(`golden ${f.gameId}: replay gives the stored outcome and result hash`, () => {
    const game = getGame(f.gameId);
    assert.ok(game);
    const { outcome } = replay(game, f.seed, f.log);
    assert.deepEqual(outcome, f.outcome);
    assert.equal(resultHash(toRecord({ ...f, outcome: outcome! })), f.resultHash);
  });
}
