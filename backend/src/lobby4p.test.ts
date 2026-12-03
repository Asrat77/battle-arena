// 4-player Ludo in the lobby with LUDO_4P on: the 4-seat queue, bots filling
// empty seats, rooms of 4 with the host's "Start now", and no rematch handshake.
// Socket payloads are untyped JSON here.
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, describe, test } from "node:test";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import { createApp } from "./app";
import { FakeClock } from "./clock";
import { BOT_OFFER_MS, BOT_PLAYER, ROOM_COUNTDOWN_MS } from "./lobby";
import { DISCONNECT_FORFEIT_MS } from "./matches";
import { MemoryStore } from "./store";

interface Client {
  socket: ClientSocket;
  events: { name: string; data: any }[];
}

const clock = new FakeClock();
const { httpServer, io, matches, identity, social } = createApp({ store: new MemoryStore(), clock, multiSeat: true });
const people = ["Alice", "Bob", "Carol", "Dawit", "Eden"].map((name) => identity.signup(name));
const [alice, bob, carol, , eden] = people;
const L = "ludo";
let url = "";
const clients: Client[] = [];

before(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

// Every test starts with nobody connected, queued, or in a live match.
afterEach(async () => {
  const live = clients.splice(0).filter((c) => c.socket.connected);
  live.forEach((c) => c.socket.disconnect());
  if (live.length) await new Promise((r) => setTimeout(r, 50));
  clock.advance(DISCONNECT_FORFEIT_MS);
  assert.equal(matches.live().length, 0);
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

function send(c: Client, event: string, msg?: unknown): Promise<any> {
  return new Promise((resolve) => (msg === undefined ? c.socket.emit(event, resolve) : c.socket.emit(event, msg, resolve)));
}

const settle = () => new Promise((r) => setTimeout(r, 50));
const last = (c: Client, name: string) => [...c.events].reverse().find((e) => e.name === name)?.data;

async function getJson(path: string) {
  const res = await fetch(url + path);
  return { status: res.status, body: await res.json() };
}

describe("4-player quick match", () => {
  test("/api/games lists 4 seats for Ludo only", async () => {
    const list = (await getJson("/api/games")).body;
    const ludo = list.find((g: any) => g.id === L);
    assert.deepEqual(ludo.seats, [2, 4]);
    assert.deepEqual(ludo.queues, { 2: 0, 4: 0 });
    for (const g of list.filter((g: any) => g.id !== L)) assert.deepEqual(g.seats, [2]);
  });

  test("four players waiting start a match of four humans", async () => {
    const cs = await Promise.all(people.slice(0, 4).map((p) => client(p.token)));
    for (const c of cs.slice(0, 3)) assert.deepEqual(await send(c, "queue:join", { gameId: L, seats: 4 }), { ok: true, state: "waiting" });
    await waitFor(cs[0], "queue:status", (d) => d.state === "waiting" && d.waiting === 3);
    const status = last(cs[2], "queue:status");
    assert.equal(status.seats, 4);
    assert.equal(status.waiting, 3);
    const games = (await getJson("/api/games")).body.find((g: any) => g.id === L);
    assert.equal(games.queue, 0, "the 2-seat count is separate");
    assert.equal(games.queues[4], 3);

    const res = await send(cs[3], "queue:join", { gameId: L, seats: 4 });
    assert.equal(res.state, "matched");
    const starts = await Promise.all(cs.map((c) => waitFor(c, "match:start", (d) => d.matchId === res.matchId)));
    assert.deepEqual(starts.map((s) => s.seat).sort(), [0, 1, 2, 3]);
    assert.deepEqual([...starts[0].players].sort(), people.slice(0, 4).map((p) => p.profile.id).sort());
    assert.equal(starts[0].bot, false);
    for (const c of cs) await waitFor(c, "queue:status", (d) => d.state === "matched" && d.matchId === res.matchId && d.seats === 4);
    // The 2-player queue was never touched.
    assert.ok(!cs.some((c) => c.events.some((e) => e.name === "queue:status" && e.data.seats === undefined)));
  });

  test("two waiting plus an accept starts two humans and two bots", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    await send(a, "queue:join", { gameId: L, seats: 4 });
    clock.advance(BOT_OFFER_MS / 2);
    await send(b, "queue:join", { gameId: L, seats: 4 });
    clock.advance(BOT_OFFER_MS / 2);
    assert.deepEqual(await waitFor(a, "queue:botOffer"), { gameId: L, seats: 4 });
    // Bob has waited only 5 s: no offer for him yet.
    assert.deepEqual(await send(b, "queue:acceptBot"), { ok: false, reason: "no bot offer yet" });

    const res = await send(a, "queue:acceptBot");
    assert.equal(res.state, "matched");
    const sa = await waitFor(a, "match:start", (d) => d.matchId === res.matchId);
    await waitFor(b, "match:start", (d) => d.matchId === res.matchId);
    await waitFor(b, "queue:status", (d) => d.state === "matched" && d.matchId === res.matchId && d.bot === true);
    assert.equal(sa.players.length, 4);
    assert.equal(sa.players.filter((p: string) => p === BOT_PLAYER).length, 2);
    assert.deepEqual([...sa.bots].sort(), sa.players.flatMap((p: string, i: number) => (p === BOT_PLAYER ? [i] : [])));
  });

  test("leaving the queue updates the count for the others", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    const c = await client(carol.token);
    for (const x of [a, b, c]) await send(x, "queue:join", { gameId: L, seats: 4 });
    await waitFor(a, "queue:status", (d) => d.waiting === 3);
    await send(b, "queue:leave");
    await waitFor(a, "queue:status", (d) => d.state === "waiting" && d.waiting === 2);
    await waitFor(c, "queue:status", (d) => d.state === "waiting" && d.waiting === 2);
    assert.deepEqual(last(b, "queue:status"), { gameId: L, seats: 4, state: "idle" });
    // Closing the tab counts as leaving too.
    c.socket.disconnect();
    await waitFor(a, "queue:status", (d) => d.waiting === 1);
  });

  test("the 2 and 4 seat Ludo queues don't mix", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    await send(a, "queue:join", { gameId: L, seats: 4 });
    assert.equal((await send(b, "queue:join", { gameId: L })).state, "waiting");
    await settle();
    assert.equal(matches.live().length, 0);
    assert.deepEqual(await send(a, "queue:join", { gameId: L, seats: 3 }), { ok: false, reason: "that many players isn't available for this game" });
    assert.deepEqual(await send(a, "queue:join", { gameId: "gebeta", seats: 4 }), { ok: false, reason: "that many players isn't available for this game" });
  });
});

describe("4-player rooms", () => {
  test("a room fills to 4 and refuses a 5th", async () => {
    const cs = await Promise.all(people.map((p) => client(p.token)));
    const { room } = await send(cs[0], "room:create", { gameId: L, seats: 4 });
    assert.equal(room.seats, 4);
    assert.equal(room.canStart, false);
    for (const c of cs.slice(1, 4)) assert.equal((await send(c, "room:join", { code: room.code })).ok, true);
    assert.deepEqual(await send(cs[4], "room:join", { code: room.code }), { ok: false, reason: "room is full" });

    // All four ready: the normal 3-2-1, then four humans.
    for (const c of cs.slice(0, 4)) await send(c, "room:ready");
    const counting = await waitFor(cs[0], "room:update", (d) => d.state === "countdown");
    assert.equal(counting.canStart, false);
    clock.advance(ROOM_COUNTDOWN_MS);
    const playing = await waitFor(cs[0], "room:update", (d) => d.state === "playing");
    const start = await waitFor(cs[3], "match:start", (d) => d.matchId === playing.matchId);
    assert.equal(start.players.length, 4);
    assert.equal(start.bot, false);
  });

  test("Start now with 2 ready gives 2 bots; only the host, and only when all are ready", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    const { room } = await send(a, "room:create", { gameId: L, seats: 4 });
    assert.deepEqual(await send(a, "room:start"), { ok: false, reason: "everyone needs to be ready, with at least 2 players" });
    await send(b, "room:join", { code: room.code });
    await send(a, "room:ready");
    assert.deepEqual(await send(a, "room:start"), { ok: false, reason: "everyone needs to be ready, with at least 2 players" });
    const ready = await send(b, "room:ready");
    assert.equal(ready.room.state, "ready-check", "not full: no countdown on its own");
    assert.equal(ready.room.canStart, true);
    assert.deepEqual(await send(b, "room:start"), { ok: false, reason: "only the host can start" });

    const started = await send(a, "room:start");
    assert.equal(started.room.state, "countdown");
    // Un-ready during the 3-2-1 stops it, and Start now has to be pressed again.
    await send(b, "room:ready", { ready: false });
    await send(b, "room:ready");
    clock.advance(ROOM_COUNTDOWN_MS);
    await settle();
    assert.equal(matches.live().length, 0);
    assert.equal(last(a, "room:update").state, "ready-check");

    // Someone joining during the 3-2-1 isn't ready, so it stops too.
    await send(a, "room:start");
    const c = await client(carol.token);
    assert.equal((await send(c, "room:join", { code: room.code })).room.state, "ready-check");
    await send(c, "room:leave");
    await send(a, "room:ready");
    await send(b, "room:ready");

    await send(a, "room:start");
    clock.advance(ROOM_COUNTDOWN_MS);
    const playing = await waitFor(a, "room:update", (d) => d.state === "playing");
    const start = await waitFor(b, "match:start", (d) => d.matchId === playing.matchId);
    assert.equal(start.players.length, 4);
    assert.deepEqual([...start.players].filter((p: string) => p !== BOT_PLAYER).sort(), [alice.profile.id, bob.profile.id].sort());
    assert.equal(start.bots.length, 2);
  });

  test("no rematch for 4 seats, and the room goes back to its ready check", async () => {
    const a = await client(alice.token);
    const b = await client(bob.token);
    const { room } = await send(a, "room:create", { gameId: L, seats: 4 });
    await send(b, "room:join", { code: room.code });
    await send(a, "room:ready");
    await send(b, "room:ready");
    await send(a, "room:start");
    clock.advance(ROOM_COUNTDOWN_MS);
    const { matchId } = await waitFor(a, "room:update", (d) => d.state === "playing");
    assert.deepEqual(await send(a, "rematch:status", { matchId }), { ok: true, available: false });
    // Both humans leave: only bots are left, so the match ends as abandoned.
    await send(a, "match:leave", { matchId });
    await send(b, "match:leave", { matchId });
    const back = await waitFor(a, "room:update", (d) => d.state === "ready-check" && d.matchId === null);
    assert.ok(back.members.every((x: any) => !x.ready));
    assert.deepEqual(await send(b, "rematch:status", { matchId }), { ok: true, available: false });
    assert.deepEqual(await send(a, "rematch:request", { matchId }), { ok: false, reason: "no rematch for this match" });
  });

  test("a staked 4-seat room is refused", async () => {
    const a = await client(alice.token);
    assert.deepEqual(await send(a, "room:create", { gameId: L, seats: 4, stake: 1000 }), { ok: false, reason: "4-player games can't be staked yet" });
    assert.deepEqual(await send(a, "room:create", { gameId: L, seats: 5 }), { ok: false, reason: "that many players isn't available for this game" });
  });

  test("an invite to a full 4-seat room is refused", async () => {
    const cs = await Promise.all(people.map((p) => client(p.token)));
    await send(cs[0], "friend:request", { profileId: eden.profile.id });
    await send(cs[4], "friend:accept", { profileId: alice.profile.id });
    const { room } = await send(cs[0], "room:create", { gameId: L, seats: 4 });
    await send(cs[1], "room:join", { code: room.code });
    assert.deepEqual(await send(cs[0], "friend:invite", { profileId: eden.profile.id, code: room.code }), { ok: true });
    await send(cs[2], "room:join", { code: room.code });
    await send(cs[3], "room:join", { code: room.code });
    assert.deepEqual(await send(cs[0], "friend:invite", { profileId: eden.profile.id, code: room.code }), { ok: false, reason: "room is full" });
    social.remove(alice.profile.id, eden.profile.id);
  });
});
