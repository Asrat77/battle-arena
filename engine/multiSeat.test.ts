// Engine support for games with more than 2 seats, checked with the test-only
// race game: seat counts, players going out, placings and verification.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { secp256k1 } from "@noble/curves/secp256k1";
import { bytesToHex } from "@noble/hashes/utils";
import { canonical } from "./canonical";
import { firstToThree } from "./games/firstToThree";
import { testRace, type RaceState } from "./games/testRace";
import { type Block, GENESIS_PREV_HASH, sealBlock } from "./ledger";
import { resultHash } from "./record";
import { checkEntry, initial, replay, ReplayError, step } from "./replay";
import type { AnySeat, LogEntry, MatchRecord } from "./types";
import { verifyMatch } from "./verify";

const SEED = "race-seed";
const add = (t: number, seat: AnySeat): LogEntry => ({ t, seat, move: { type: "add" } });
const forfeit = (t: number, seat: AnySeat): LogEntry => ({ t, seat: "system", move: { type: "forfeit", seat } });

/** Bots on every seat, with a timeout every few turns, until the match ends. */
function playOut(seats: number, extra: LogEntry[] = []): LogEntry[] {
  let cur = initial(testRace, SEED, seats);
  const log: LogEntry[] = [];
  for (const e of extra) {
    cur = step(testRace, SEED, cur, e, log.length);
    log.push(e);
  }
  while (!cur.outcome) {
    const seat = testRace.activeSeats(cur.state)[0];
    const entry: LogEntry = log.length % 5 === 4 ? { t: log.length, seat: "system", move: { type: "timeout" } } : add(log.length, seat);
    cur = step(testRace, SEED, cur, entry, log.length);
    log.push(entry);
  }
  return log;
}

describe("seat counts", () => {
  test("a 4-seat replay is deterministic", () => {
    const log = playOut(4);
    const a = replay(testRace, SEED, log, 4);
    assert.equal(canonical(a), canonical(replay(testRace, SEED, structuredClone(log), 4)));
    assert.equal(a.seats, 4);
    assert.deepEqual(a.outcome, { winner: 0, draw: false, reason: "reached 3", placings: [0, 1, 2, 3] });
  });

  test("replay and initial default to 2 seats", () => {
    assert.equal(initial(firstToThree, SEED).seats, 2);
    assert.equal(initial(testRace, SEED).state.seats, 2);
  });

  test("a seat count the game does not allow is refused", () => {
    assert.throws(() => initial(firstToThree, SEED, 4), /cannot be played with 4 seats/);
    assert.throws(() => initial(testRace, SEED, 5), /cannot be played with 5 seats/);
    assert.throws(() => replay(testRace, SEED, [], 1), /cannot be played with 1 seats/);
  });

  test("seats out of range are refused, for moves and forfeits", () => {
    const two = initial(testRace, SEED, 2);
    assert.equal(checkEntry(testRace, two, add(1, 2)), "bad seat");
    assert.equal(checkEntry(testRace, two, forfeit(1, 2)), "bad forfeit seat");
    const four = initial(testRace, SEED, 4);
    assert.equal(checkEntry(testRace, four, add(1, 4 as AnySeat)), "bad seat");
    assert.equal(checkEntry(testRace, four, forfeit(1, 4 as AnySeat)), "bad forfeit seat");
    assert.equal(checkEntry(testRace, four, { t: 1, seat: 1.5 as AnySeat, move: { type: "add" } }), "bad seat");
    assert.equal(checkEntry(testRace, four, forfeit(1, 3)), null);
    assert.equal(checkEntry(testRace, four, add(1, 1)), "not your turn");
  });
});

describe("going out with more than 2 seats", () => {
  test("a forfeit puts that seat out and play goes on", () => {
    const cur = replay<RaceState>(testRace, SEED, [add(1, 0), forfeit(2, 1)], 4);
    assert.equal(cur.outcome, null);
    assert.deepEqual(cur.state.out, [1]);
    assert.equal(cur.state.turn, 2, "seat 1 is skipped");
    assert.throws(() => replay(testRace, SEED, [add(1, 0), forfeit(2, 1), forfeit(3, 1)], 4), (e: unknown) => e instanceof ReplayError && /already out/.test(e.message));
  });

  test("the last seat in play wins, and placings rank the later out higher", () => {
    const { outcome } = replay(testRace, SEED, [add(1, 0), forfeit(2, 2), forfeit(3, 0), forfeit(4, 3)], 4);
    assert.deepEqual(outcome, { winner: 1, draw: false, reason: "last one in play", placings: [1, 3, 0, 2] });
  });

  test("a full match with a player out still finishes with placings for every seat", () => {
    const log = playOut(4, [forfeit(0, 3)]);
    const { outcome } = replay(testRace, SEED, log, 4);
    assert.equal(outcome?.placings?.length, 4);
    assert.equal(outcome?.placings?.at(-1), 3);
  });

  test("with 2 seats a forfeit still ends the match for the other seat, without placings", () => {
    const cur = replay(testRace, SEED, [add(1, 0), forfeit(2, 0)], 2);
    assert.deepEqual(cur.outcome, { winner: 1, draw: false, reason: "forfeit" });
    assert.deepEqual((cur.state as { out: unknown[] }).out, [], "the game's own forfeit is not used for 2 seats");
  });
});

describe("verify", () => {
  const privateKey = bytesToHex(secp256k1.utils.randomPrivateKey());
  const publicKey = bytesToHex(secp256k1.getPublicKey(privateKey));

  function signed(record: MatchRecord, commitments: Record<string, string>): Block[] {
    const payloads = [
      { kind: "commit" as const, payload: { matchId: record.matchId, gameId: record.gameId, players: record.players, commitments } },
      { kind: "result" as const, payload: { matchId: record.matchId, winner: record.outcome.winner, ts: record.endedAt, resultHash: resultHash(record) } },
    ];
    const chain: Block[] = [];
    payloads.forEach(({ kind, payload }, i) => {
      chain.push(sealBlock({ index: i, prevHash: i ? chain[i - 1].hash : GENESIS_PREV_HASH, ts: 1 + i, kind, payload }, privateKey));
    });
    return chain;
  }

  test("a 4-seat record verifies, checking every seat's commitment", () => {
    const log = playOut(4, [forfeit(0, 2)]);
    const { state, outcome } = replay(testRace, SEED, log, 4);
    const record: MatchRecord = { matchId: "r4", gameId: testRace.id, players: ["a", "b", "c", "d"], bot: true, seed: SEED, log, outcome: outcome!, startedAt: 0, endedAt: log.length };
    const commitments = testRace.commitments!(state);
    assert.deepEqual(Object.keys(commitments), ["0", "1", "2", "3"]);
    const report = verifyMatch({ record, blocks: signed(record, commitments), publicKey, game: testRace });
    assert.ok(report.ok, JSON.stringify(report.checks.filter((c) => !c.ok)));

    // Replayed as 2 seats (a dropped player), it no longer verifies.
    const short = { ...record, players: ["a", "b"] };
    assert.equal(verifyMatch({ record: short, blocks: signed(short, commitments), publicKey, game: testRace }).ok, false);
  });
});
