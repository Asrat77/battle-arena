// The match runtime with more than 2 seats: bots per seat, views per seat,
// and players going out while the match goes on (4-player Ludo, task 2).
// Uses the test-only race game so it does not depend on any real game's rules.
// Socket payloads are untyped JSON here.
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, describe, test } from "node:test";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import { firstToThree } from "../../engine/games/firstToThree";
import { testRace, type RaceState } from "../../engine/games/testRace";
import { replay } from "../../engine/replay";
import type { MatchRecord } from "../../engine/types";
import { createApp } from "./app";
import { FakeClock } from "./clock";
import { MemoryStore } from "./store";
import { BOT_DELAY_MS, BOT_DELAY_MULTI_MS, DISCONNECT_FORFEIT_MS, type Match } from "./matches";

const race = (m: Match) => m.cur.state as RaceState;
/** No turn clock, so time can pass without timeouts moving the match. */
const noTimer = { ...testRace, id: "test-race-no-timer", deadlineMs: () => null };

interface Client {
  socket: ClientSocket;
  events: { name: string; data: any }[];
}

const clock = new FakeClock();
const { httpServer, io, matches, identity } = createApp({ store: new MemoryStore(), clock });
const [alice, bob, carol, dave, eve] = ["Alice", "Bob", "Carol", "Dave", "Eve"].map((name) => identity.signup(name));
let url = "";
const clients: Client[] = [];
const ends: { id: string; record: MatchRecord | null }[] = [];
matches.on("end", (m: Match, record: MatchRecord | null) => ends.push({ id: m.id, record }));
const endsOf = (m: Match) => ends.filter((e) => e.id === m.id);

before(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  const live = clients.splice(0).filter((c) => c.socket.connected);
  live.forEach((c) => c.socket.disconnect());
  if (live.length) await new Promise((r) => setTimeout(r, 50));
});

after(() => {
  io.close();
});

async function client(token: string): Promise<Client> {
  const socket = connect(url, { auth: { token }, transports: ["websocket"], forceNew: true, reconnection: false });
  const c: Client = { socket, events: [] };
  socket.onAny((name, data) => c.events.push({ name, data }));
  clients.push(c);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return c;
}

function waitFor(c: Client, name: string, pred: (d: any) => boolean = () => true, ms = 2000): Promise<any> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const hit = c.events.find((e) => e.name === name && pred(e.data));
      if (hit) return resolve(hit.data);
      if (Date.now() - started > ms) return reject(new Error(`timed out waiting for ${name}`));
      setTimeout(tick, 5);
    };
    tick();
  });
}

const viewAt = (c: Client, matchId: string, seq: number) =>
  waitFor(c, "match:view", (d) => d.matchId === matchId && d.seq === seq);

function move(c: Client, matchId: string, m: unknown): Promise<{ ok: boolean; reason?: string }> {
  return new Promise((resolve) => c.socket.emit("match:move", { matchId, move: m }, resolve));
}

function send(c: Client, event: string, payload: unknown): Promise<{ ok: boolean; reason?: string }> {
  return new Promise((resolve) => c.socket.emit(event, payload, resolve));
}

async function disconnect(c: Client) {
  c.socket.disconnect();
  await new Promise((r) => setTimeout(r, 50));
}

const add = { type: "add" };

describe("match runtime with more than 2 seats", () => {
  test("create refuses a seat count the game does not allow", () => {
    const four = [alice, bob, carol, dave].map((p) => p.profile.id);
    assert.throws(() => matches.create({ game: firstToThree, players: four }), /cannot be played with 4 seats/);
    assert.throws(() => matches.create({ game: testRace, players: [...four, eve.profile.id] }), /cannot be played with 5 seats/);
    assert.throws(() => matches.create({ game: testRace, players: four, botSeats: [1, 4 as any] }), /bot seat out of range/);
  });

  test("1 human and 3 bots play to the end, each bot on its own rng stream", async () => {
    const draws: { seat: number; len: number; n: number }[] = [];
    const spy = {
      ...testRace,
      id: "test-race-spy",
      bot: (view: any, seat: number, rng: { int(n: number): number }) => {
        draws.push({ seat, len: view.counts.reduce((a: number, b: number) => a + b, 0), n: rng.int(1e9) });
        return add;
      },
    };
    const a = await client(alice.token);
    const m = matches.create({ game: spy, players: [alice.profile.id, "bot", "bot", "bot"], botSeats: [1, 2, 3] });
    const start = await waitFor(a, "match:start", (d) => d.matchId === m.id);
    assert.equal(start.seat, 0);
    assert.equal(start.players.length, 4);
    assert.deepEqual(start.bots, [1, 2, 3]);
    assert.equal(start.botSeat, 1);
    assert.equal(start.bot, true);

    let seq = 0;
    while (!m.cur.outcome) {
      const turn = race(m).turn;
      if (turn === 0) assert.deepEqual(await move(a, m.id, add), { ok: true });
      else {
        // One bot move at a time: the next bot's timer could also fall inside a long advance.
        const before = m.log.length;
        for (let ms = 0; m.log.length === before && ms <= BOT_DELAY_MS[1]; ms += 100) clock.advance(100);
        assert.equal(m.log.length, before + 1);
        assert.equal(m.log.at(-1)!.seat, turn);
      }
      seq += 1;
      await viewAt(a, m.id, seq);
    }
    assert.deepEqual(m.cur.outcome, { winner: 0, draw: false, reason: "reached 3", placings: [0, 1, 2, 3] });
    assert.ok(m.log.every((e) => e.seat !== "system"));
    await waitFor(a, "match:end", (d) => d.matchId === m.id);

    // 3 bots x 2 turns each, and no two draws repeat (shared streams would mirror).
    assert.equal(draws.length, 6);
    assert.equal(new Set(draws.map((d) => d.n)).size, draws.length);
    assert.deepEqual([...new Set(draws.map((d) => d.seat))].sort(), [1, 2, 3]);

    assert.equal(endsOf(m).length, 1);
    const record = endsOf(m)[0].record!;
    assert.equal(record.players.length, 4);
    assert.equal(record.bot, true);
    assert.deepEqual(record.outcome.placings, [0, 1, 2, 3]);
    assert.deepEqual(replay(spy, record.seed, record.log, 4).outcome, record.outcome);
  });

  test("every seat room gets its view and a spectator gets the spectator view", async () => {
    const cs = await Promise.all([alice, bob, carol, dave].map((p) => client(p.token)));
    const m = matches.create({ game: testRace, players: [alice, bob, carol, dave].map((p) => p.profile.id) });
    for (const [i, c] of cs.entries()) {
      const start = await waitFor(c, "match:start", (d) => d.matchId === m.id);
      assert.equal(start.seat, i);
      assert.deepEqual(start.bots, []);
      assert.equal(start.botSeat, null);
      const v = await viewAt(c, m.id, 0);
      assert.deepEqual(v.activeSeats, [0]);
      assert.equal(v.view.tokens, undefined);
    }

    const spectator = await client(eve.token);
    assert.deepEqual(await send(spectator, "match:watch", { matchId: m.id }), { ok: true });
    const start = await waitFor(spectator, "match:start", (d) => d.matchId === m.id);
    assert.equal(start.seat, "spectator");
    assert.equal(start.players.length, 4);
    await viewAt(spectator, m.id, 0);

    assert.deepEqual(await move(cs[0], m.id, add), { ok: true });
    for (const c of [...cs, spectator]) await viewAt(c, m.id, 1);
    assert.deepEqual(await move(cs[2], m.id, add), { ok: false, reason: "not your turn" });
    assert.deepEqual(await move(cs[1], m.id, add), { ok: true });
    await viewAt(spectator, m.id, 2);
    assert.deepEqual(matches.spectators(m), [eve.profile.id]);
  });

  test("a human who leaves is out, play goes on, and they are free to play elsewhere", async () => {
    const cs = await Promise.all([alice, bob, carol, dave].map((p) => client(p.token)));
    const m = matches.create({ game: testRace, players: [alice, bob, carol, dave].map((p) => p.profile.id) });
    await viewAt(cs[1], m.id, 0);

    assert.deepEqual(await send(cs[1], "match:leave", { matchId: m.id }), { ok: true });
    assert.deepEqual(m.log.at(-1)!.move, { type: "forfeit", seat: 1 });
    assert.equal(m.cur.outcome, null);
    assert.deepEqual(race(m).out, [1]);
    const activeIds = (p: { profile: { id: string } }) => matches.activeFor(p.profile.id).map((x) => x.id);
    assert.ok(!activeIds(bob).includes(m.id));
    assert.ok(activeIds(alice).includes(m.id));

    // The out player still sees the match from their seat, but cannot move.
    const outView = await viewAt(cs[1], m.id, 1);
    assert.deepEqual(outView.view.out, [1]);
    assert.deepEqual(await move(cs[0], m.id, add), { ok: true });
    assert.equal(race(m).turn, 2, "seat 1 is skipped");
    await viewAt(cs[1], m.id, 2);
    assert.deepEqual(await move(cs[1], m.id, add), { ok: false, reason: "you are out of this match" });

    // Watching again (a reload) gives their seat view back, not a spectator one.
    const again = await client(bob.token);
    assert.deepEqual(await send(again, "match:watch", { matchId: m.id }), { ok: true });
    const start = await waitFor(again, "match:start", (d) => d.matchId === m.id);
    assert.equal(start.seat, 1);
    assert.deepEqual(matches.spectators(m), []);

    // Leaving again changes nothing.
    assert.deepEqual(await send(again, "match:leave", { matchId: m.id }), { ok: true });
    assert.equal(m.log.length, 2);
  });

  test("when one of 3 humans stays away for 30 s that seat is out and the others carry on", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    const c = await client(carol.token);
    const m = matches.create({
      game: noTimer,
      players: [alice.profile.id, bob.profile.id, carol.profile.id, "bot"],
      botSeats: [3],
    });
    await viewAt(a, m.id, 0);

    await disconnect(c);
    const presence = await waitFor(a, "match:presence", (d) => d.matchId === m.id && d.away[2] !== null);
    assert.equal(presence.away.length, 4);
    assert.deepEqual(presence.away.map((x: number | null) => x !== null), [false, false, true, false]);

    clock.advance(DISCONNECT_FORFEIT_MS);
    assert.deepEqual(m.log.at(-1), { t: clock.now(), seat: "system", move: { type: "forfeit", seat: 2 } });
    assert.equal(m.cur.outcome, null);
    assert.deepEqual(m.away, [null, null, null, null]);
    assert.ok(!matches.activeFor(carol.profile.id).some((x) => x.id === m.id));

    // Alice, Bob and the bot carry on; Carol's turn is skipped.
    assert.deepEqual(await move(a, m.id, add), { ok: true });
    assert.deepEqual(await move(b, m.id, add), { ok: true });
    assert.equal(race(m).turn, 3);
    clock.advance(BOT_DELAY_MS[1]);
    assert.equal(m.log.at(-1)!.seat, 3);
    assert.equal(race(m).turn, 0);
    await viewAt(b, m.id, 4);
  });

  test("bots in a 4-seat match think faster than in a 2-seat one", async () => {
    const a = await client(alice.token);
    const m = matches.create({ game: noTimer, players: [alice.profile.id, "bot", "bot", "bot"], botSeats: [1, 2, 3] });
    await viewAt(a, m.id, 0);
    assert.deepEqual(await move(a, m.id, add), { ok: true });
    const before = m.log.length;
    clock.advance(BOT_DELAY_MULTI_MS[0] - 1);
    assert.equal(m.log.length, before, "not before the minimum");
    clock.advance(BOT_DELAY_MULTI_MS[1]);
    assert.ok(m.log.length > before, "a bot moved within the multi-seat maximum");
    assert.ok(BOT_DELAY_MULTI_MS[1] < BOT_DELAY_MS[1]);
    await send(a, "match:leave", { matchId: m.id });
  });

  test("the last human going out with only bots left ends the match as abandoned, once", async () => {
    const a = await client(alice.token);
    const m = matches.create({ game: noTimer, players: [alice.profile.id, "bot", "bot", "bot"], botSeats: [1, 2, 3] });
    await viewAt(a, m.id, 0);
    assert.deepEqual(await move(a, m.id, add), { ok: true });

    assert.deepEqual(await send(a, "match:leave", { matchId: m.id }), { ok: true });
    assert.deepEqual(
      m.log.slice(1).map((e) => e.move),
      [{ type: "forfeit", seat: 0 }, { type: "abandon" }],
    );
    assert.deepEqual(m.cur.outcome, { winner: null, draw: true, reason: "abandoned" });
    const end = await waitFor(a, "match:end", (d) => d.matchId === m.id);
    assert.equal(end.outcome.reason, "abandoned");

    // No bot keeps playing after the end.
    clock.advance(BOT_DELAY_MS[1] * 4);
    assert.equal(m.log.length, 3);
    assert.equal(endsOf(m).length, 1);
    const record = endsOf(m)[0].record!;
    assert.deepEqual(replay(noTimer, record.seed, record.log, 4).outcome, record.outcome);
  });

  test("the last human left in play wins, with complete placings", async () => {
    const cs = await Promise.all([alice, bob, carol, dave].map((p) => client(p.token)));
    const m = matches.create({ game: testRace, players: [alice, bob, carol, dave].map((p) => p.profile.id) });
    await viewAt(cs[0], m.id, 0);

    await send(cs[1], "match:leave", { matchId: m.id });
    await send(cs[2], "match:leave", { matchId: m.id });
    assert.equal(m.cur.outcome, null);
    await send(cs[3], "match:leave", { matchId: m.id });

    assert.deepEqual(m.cur.outcome, { winner: 0, draw: false, reason: "last one in play", placings: [0, 3, 2, 1] });
    for (const c of cs) {
      const end = await waitFor(c, "match:end", (d) => d.matchId === m.id);
      assert.deepEqual(end.outcome.placings, [0, 3, 2, 1]);
    }
    assert.equal(endsOf(m).length, 1);
    const record = endsOf(m)[0].record!;
    assert.deepEqual(record.players, [alice, bob, carol, dave].map((p) => p.profile.id));
    assert.deepEqual(record.outcome.placings, [0, 3, 2, 1]);
  });

  test("a 2-seat match keeps 2-long payloads", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    const m = matches.create({ game: testRace, players: [alice.profile.id, bob.profile.id] });
    const start = await waitFor(a, "match:start", (d) => d.matchId === m.id);
    assert.equal(start.players.length, 2);
    assert.deepEqual(start.bots, []);
    await viewAt(b, m.id, 0);
    await disconnect(b);
    const presence = await waitFor(a, "match:presence", (d) => d.matchId === m.id);
    assert.equal(presence.away.length, 2);
    a.socket.emit("match:leave", { matchId: m.id });
    const end = await waitFor(a, "match:end", (d) => d.matchId === m.id);
    assert.deepEqual(end.outcome, { winner: 1, draw: false, reason: "forfeit" });
  });
});
