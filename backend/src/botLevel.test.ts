// Bot difficulty for Gebeta: chosen at queue:acceptBot, fixed per match, kept on
// the start payload and the record, and kept by "Play again". Games without
// levels ignore it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import { firstToThree } from "../../engine/games/firstToThree";
import { listGames } from "../../engine/registry";
import { createApp } from "./app";
import { FakeClock } from "./clock";
import { BOT_OFFER_MS } from "./lobby";
import { MemoryStore } from "./store";

const clock = new FakeClock();
// Every registered game has levels now; first-to-three is the one without.
const games = [...listGames(), firstToThree];
const { httpServer, io, matches, identity } = createApp({
  store: new MemoryStore(),
  clock,
  games: { get: (id) => games.find((g) => g.id === id), list: () => games },
});
let url = "";
const sockets: ClientSocket[] = [];

before(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});
after(() => {
  sockets.forEach((s) => s.disconnect());
  io.close();
});

async function play(name: string, gameId: string, acceptArg?: unknown) {
  const user = identity.signup(name);
  const s = connect(url, { auth: { token: user.token }, transports: ["websocket"], forceNew: true, reconnection: false });
  sockets.push(s);
  await new Promise<void>((r) => s.once("connect", () => r()));
  const send = (ev: string, msg?: unknown) => new Promise<any>((r) => (msg === undefined ? s.emit(ev, r) : s.emit(ev, msg, r)));
  const offered = new Promise<void>((r) => s.once("queue:botOffer", () => r()));
  await send("queue:join", { gameId });
  clock.advance(BOT_OFFER_MS);
  await offered;
  const res = await send("queue:acceptBot", acceptArg);
  return { send, res, matchId: res.matchId as string };
}

describe("bot difficulty", () => {
  for (const level of ["easy", "medium", "hard"]) {
    test(`gebeta bot plays at ${level}`, async () => {
      const { matchId } = await play(`lv-${level}`, "gebeta", { level });
      assert.equal(matches.get(matchId)!.botLevel, level);
    });
  }

  test("no level or an unknown level falls back to medium", async () => {
    assert.equal(matches.get((await play("lv-none", "gebeta")).matchId)!.botLevel, "medium");
    assert.equal(matches.get((await play("lv-bad", "gebeta", { level: "godlike" })).matchId)!.botLevel, "medium");
    assert.equal(matches.get((await play("lv-obj", "gebeta", { level: { a: 1 } })).matchId)!.botLevel, "medium");
  });

  test("games without levels ignore it", async () => {
    const { matchId } = await play("lv-ftt", firstToThree.id, { level: "hard" });
    assert.equal(matches.get(matchId)!.botLevel, undefined);
  });

  test("play again keeps the level", async () => {
    const p = await play("lv-again", "gebeta", { level: "hard" });
    const m = matches.get(p.matchId)!;
    (matches as any).forfeit(m, m.botSeat === 0 ? 1 : 0);
    assert.ok(m.cur.outcome);
    const r = await p.send("rematch:request", { matchId: p.matchId });
    assert.equal(r.state, "matched");
    assert.equal(matches.get(r.matchId)!.botLevel, "hard");
  });
});
