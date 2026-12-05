// Lobby: per-game quick-match queues with a bot offer, and private rooms
// joined by a 5-character code. Both end in matches.create(); the runtime
// takes over from there. A match the lobby started can be replayed from its
// result card: straight away against the bot, or once both players ask.
// Games that allow more seats (4-player Ludo, behind LUDO_4P) get their own
// queue per seat count, bots filling empty seats, and rooms of that size.

import { randomInt } from "node:crypto";
import { Router } from "express";
import type { Server, Socket } from "socket.io";
import { getGame, listGames } from "../../engine/registry";
import { allowedSeats } from "../../engine/replay";
import type { AnyGame, AnySeat, Seat } from "../../engine/types";
import { systemClock, type Clock, type TimerHandle } from "./clock";
import type { Identity } from "./identity";
import { profileRoom, type Match, type MatchRuntime } from "./matches";
import type { Wallet } from "./wallet";

export const BOT_OFFER_MS = 10_000;
/** Both players ready → 3-2-1, then the match starts. Either can un-ready to stop it. */
export const ROOM_COUNTDOWN_MS = 3_000;
export const ROOM_CODE_LENGTH = 5;
// No 0/O or 1/I/L, so a code read aloud or off a screen is unambiguous.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const BOT_PLAYER = "bot";
/** How long after a match ends its result card can still start a rematch. */
export const REMATCH_WINDOW_MS = 5 * 60_000;

interface QueueEntry {
  profileId: string;
  since: number;
  botOffered: boolean;
  timer?: TimerHandle;
}

interface RoomMember {
  profileId: string;
  ready: boolean;
}

interface Room {
  code: string;
  game: AnyGame;
  host: string;
  members: RoomMember[];
  matchId: string | null;
  /** The room's previous match, so its spectators keep the room chat after it ends. */
  lastMatchId: string | null;
  /** Every match played in the room, so spectators of an earlier one keep its chat across rematches. */
  matchIds: string[];
  /** Set while both are ready and the 3-2-1 runs. */
  countdown?: { endsAt: number; timer: TimerHandle };
  createdAt: number;
  /** Santim each player puts in, or null for a friendly room. */
  stake: number | null;
  /** How many seats the room's matches have: 2, or 4 for 4-player Ludo. */
  seats: number;
  /** The host pressed "Start now" in a room that isn't full: the countdown runs and bots fill the empty seats. */
  startEarly: boolean;
}

type RematchState = "open" | "offered" | "matched" | "declined" | "closed";

/** What it takes to play a lobby match again, kept per match id. */
interface Rematch {
  game: AnyGame;
  players: [string, string];
  botSeat: Seat | null;
  /** Bot difficulty, so "Play again" keeps it. */
  botLevel?: string;
  /** The room it was started from, so a rematch keeps the room in step. */
  room: string | null;
  /** Staked matches have no rematch button: both ready up in the room again, which holds new stakes. */
  staked: boolean;
  ended: boolean;
  state: RematchState;
  /** Profiles that asked for a rematch, in order. */
  wants: string[];
  /** The match the rematch started. */
  next: string | null;
  timer?: TimerHandle;
}

export interface LobbyOptions {
  clock?: Clock;
  /** Game lookup, so tests can use a test game. Defaults to the engine registry. */
  games?: { get(id: string): AnyGame | undefined; list(): AnyGame[] };
  /** Holds stakes for staked rooms. Without it rooms can't be staked. */
  wallet?: Wallet;
  /** Anti-collusion limits (stakeLimits.ts): why these players can't stake together, or null. */
  stakeLimits?: { check(players: string[], stake: number): string | null };
  /** LUDO_4P: open the seat counts above 2 that games allow. Off, every game is 2 seats only. */
  multiSeat?: boolean;
}

/**
 * Games that can't be staked: tic-tac-toe is a draw whenever both play well, and
 * bingo is mostly luck (audit M8), which makes it betting on chance, not skill.
 * Ludo is dice-led too, but asrat chose to allow it: dice come from a server-made
 * 128-bit seed that no view carries and that is published only once the match is over.
 */
export const UNSTAKED_GAMES = new Set(["tic-tac-toe", "bingo"]);

type Ack = (res: { ok: true; [k: string]: unknown } | { ok: false; reason: string }) => void;

export const roomChannel = (code: string) => `room:${code}`;

/** The 2-seat queue keeps the bare game id, so nothing about it changes. */
const queueKey = (gameId: string, seats: number) => (seats === 2 ? gameId : `${gameId}:${seats}`);
const parseQueueKey = (key: string) => {
  const i = key.lastIndexOf(":");
  return i === -1 ? { gameId: key, seats: 2 } : { gameId: key.slice(0, i), seats: Number(key.slice(i + 1)) };
};

/** Fisher-Yates with crypto randomness, so no seat is favoured. */
function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Humans plus bots in the empty seats, all in a random order, and which seats the bots got. */
function fillWithBots(humans: string[], seats: number) {
  const players = shuffle([...humans, ...Array.from({ length: seats - humans.length }, () => BOT_PLAYER)]);
  const bots = players.flatMap((p, seat) => (p === BOT_PLAYER ? [seat as AnySeat] : []));
  return { players, bots };
}

export class Lobby {
  private queues = new Map<string, QueueEntry[]>();
  private rooms = new Map<string, Room>();
  /** Which room each profile is in (one at a time). */
  private roomOf = new Map<string, string>();
  private rematches = new Map<string, Rematch>();
  /** Match ID to the code of the room it was played in; kept after the room closes. */
  private matchRooms = new Map<string, string>();
  private readonly clock: Clock;
  private readonly games: NonNullable<LobbyOptions["games"]>;
  private readonly wallet: Wallet | undefined;
  private readonly stakeLimits: LobbyOptions["stakeLimits"];
  private readonly multiSeat: boolean;

  constructor(
    private readonly io: Server,
    private readonly matches: MatchRuntime,
    private readonly identity: Identity,
    opts: LobbyOptions = {},
  ) {
    this.clock = opts.clock ?? systemClock;
    this.games = opts.games ?? { get: getGame, list: listGames };
    this.wallet = opts.wallet;
    this.stakeLimits = opts.stakeLimits;
    this.multiSeat = opts.multiSeat ?? false;
    matches.on("end", (m: Match) => this.matchEnded(m));
  }

  /** Seat counts a match of this game can be set up with right now. */
  openSeats(game: AnyGame): number[] {
    const seats = [...allowedSeats(game)];
    return this.multiSeat ? seats : seats.filter((n) => n === 2);
  }

  /** The seat count asked for (2 when left out), or null if it isn't open for this game. */
  private seatsFor(game: AnyGame, raw: unknown): number | null {
    const seats = raw == null ? 2 : raw;
    return typeof seats === "number" && this.openSeats(game).includes(seats) ? seats : null;
  }

  /** Game list with the open seat counts, and how many are waiting in quick match and playing right now. */
  gameList() {
    const live = this.matches.live();
    return this.games.list().map((g) => {
      const seats = this.openSeats(g);
      return {
        id: g.id,
        name: g.name,
        seats,
        queue: this.queue(g.id).length,
        queues: Object.fromEntries(seats.map((n) => [n, this.queue(queueKey(g.id, n)).length])),
        live: live.filter((m) => m.game.id === g.id).length,
      };
    });
  }

  /** Live matches anyone can watch, newest first, for the lobby's "watch" list. */
  liveMatches(gameId?: string) {
    return this.matches
      .live()
      .filter((m) => !gameId || m.game.id === gameId)
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((m) => ({
        matchId: m.id,
        gameId: m.game.id,
        gameName: m.game.name,
        players: m.players.map((p, seat) => ({
          profileId: p,
          name: m.bots.includes(seat as Seat) ? "Bot" : (this.identity.get(p)?.name ?? null),
        })),
        bot: m.bots.length > 0,
        startedAt: m.startedAt,
        spectators: this.matches.spectators(m).length,
        room: this.roomOfMatch(m.id)?.code ?? null,
        link: `/match/${m.id}`,
      }));
  }

  /**
   * Room code and members for chat, by code. `watchMatchId` is the live match,
   * or the last one once it ends: its spectators still belong to the room.
   */
  roomInfo(
    code: string,
  ): { code: string; members: string[]; matchId: string | null; watchMatchId: string | null; matchIds: string[] } | undefined {
    const room = this.rooms.get(code.trim().toUpperCase());
    return (
      room && {
        code: room.code,
        members: room.members.map((x) => x.profileId),
        matchId: room.matchId,
        watchMatchId: room.matchId ?? room.lastMatchId,
        matchIds: [...room.matchIds],
      }
    );
  }

  /** The room a match was started from, while the room exists and the match is one of its own. */
  roomOfMatch(matchId: string) {
    const code = this.matchRooms.get(matchId);
    return code ? this.roomInfo(code) : undefined;
  }

  /** The code of the room a match was played in, even after the room is gone (its chat history keeps that key). */
  roomCodeOfMatch(matchId: string): string | undefined {
    return this.matchRooms.get(matchId);
  }

  attach(socket: Socket, profileId: string) {
    const reply = (ack: Ack | undefined, res: Parameters<Ack>[0]) => {
      if (res.ok === false) socket.emit("lobby:error", { reason: res.reason });
      if (typeof ack === "function") ack(res);
    };

    // A refresh lands back on the room screen with the current state.
    const code = this.roomOf.get(profileId);
    if (code) {
      socket.join(roomChannel(code));
      socket.emit("room:update", this.roomPayload(this.rooms.get(code)!));
    }

    socket.on("queue:join", (msg: { gameId?: unknown; seats?: unknown }, ack?: Ack) =>
      reply(ack, this.joinQueue(profileId, msg?.gameId, msg?.seats)),
    );
    socket.on("queue:leave", (_msg: unknown, ack?: Ack) => {
      if (typeof _msg === "function") ack = _msg as Ack;
      this.leaveQueues(profileId);
      reply(ack, { ok: true });
    });
    socket.on("queue:acceptBot", (_msg: unknown, ack?: Ack) => {
      if (typeof _msg === "function") ack = _msg as Ack;
      const level = _msg && typeof _msg === "object" ? (_msg as { level?: unknown }).level : undefined;
      reply(ack, this.acceptBot(profileId, typeof level === "string" ? level : undefined));
    });

    socket.on("rematch:status", (msg: { matchId?: unknown }, ack?: Ack) => {
      if (typeof ack === "function") ack(this.rematchStatus(profileId, msg?.matchId));
    });
    socket.on("rematch:request", (msg: { matchId?: unknown }, ack?: Ack) => reply(ack, this.requestRematch(profileId, msg?.matchId)));
    socket.on("rematch:cancel", (msg: { matchId?: unknown }, ack?: Ack) => reply(ack, this.cancelRematch(profileId, msg?.matchId)));

    socket.on("room:create", (msg: { gameId?: unknown; stake?: unknown; seats?: unknown }, ack?: Ack) =>
      reply(ack, this.createRoom(profileId, msg?.gameId, msg?.stake, msg?.seats)),
    );
    socket.on("room:join", (msg: { code?: unknown }, ack?: Ack) => reply(ack, this.joinRoom(profileId, msg?.code)));
    socket.on("room:ready", (msg: { ready?: unknown } | Ack | undefined, ack?: Ack) => {
      if (typeof msg === "function") [ack, msg] = [msg, undefined];
      reply(ack, this.setReady(profileId, (msg as { ready?: unknown } | undefined)?.ready !== false));
    });
    socket.on("room:start", (_msg: unknown, ack?: Ack) => {
      if (typeof _msg === "function") ack = _msg as Ack;
      reply(ack, this.startEarly(profileId));
    });
    socket.on("room:leave", (_msg: unknown, ack?: Ack) => {
      if (typeof _msg === "function") ack = _msg as Ack;
      this.leaveRoom(profileId);
      reply(ack, { ok: true });
    });

    socket.on("disconnect", () => {
      if (this.isOnline(profileId)) return;
      // Leaving the page drops you from quick match; rooms keep your seat so a
      // refresh of the /r/<code> link comes back, but you are no longer ready.
      this.leaveQueues(profileId);
      const room = this.currentRoom(profileId);
      const me = room?.members.find((x) => x.profileId === profileId);
      if (room && me?.ready && !room.matchId) {
        me.ready = false;
        this.syncCountdown(room);
        this.broadcastRoom(room);
      }
    });
  }

  // ---- quick match ----

  joinQueue(profileId: string, gameId: unknown, rawSeats?: unknown) {
    const game = typeof gameId === "string" ? this.games.get(gameId) : undefined;
    if (!game) return { ok: false as const, reason: "unknown game" };
    const seats = this.seatsFor(game, rawSeats);
    if (seats === null) return { ok: false as const, reason: "that many players isn't available for this game" };
    // Joining again once paired (a reconnect, or React mounting the queue
    // screen twice) lands on that match rather than an error.
    const live = this.matches.activeFor(profileId);
    const current = live.find((m) => m.game.id === game.id);
    if (current) return this.resume(profileId, current);
    if (live.length) return { ok: false as const, reason: "already in a match" };

    const key = queueKey(game.id, seats);
    const queue = this.queue(key);
    const mine = queue.find((e) => e.profileId === profileId);
    if (mine) {
      this.sendStatus(profileId, key, mine);
      return { ok: true as const, state: "waiting" };
    }
    this.leaveQueues(profileId);
    this.leaveRoom(profileId);
    if (seats > 2) return this.joinMultiQueue(profileId, game, seats);

    const opponent = queue.shift();
    if (opponent) {
      opponent.timer?.cancel();
      // Seat order is random so neither side always moves first.
      const players: [string, string] =
        randomInt(2) === 0 ? [opponent.profileId, profileId] : [profileId, opponent.profileId];
      const m = this.start(game, players, [], null);
      for (const p of players) this.emitTo(p, "queue:status", { gameId: game.id, state: "matched", matchId: m.id });
      return { ok: true as const, state: "matched", matchId: m.id };
    }

    const entry: QueueEntry = { profileId, since: this.clock.now(), botOffered: false };
    entry.timer = this.clock.setTimeout(() => {
      entry.timer = undefined;
      entry.botOffered = true;
      this.emitTo(profileId, "queue:botOffer", { gameId: game.id });
    }, BOT_OFFER_MS);
    queue.push(entry);
    this.sendStatus(profileId, game.id, entry);
    return { ok: true as const, state: "waiting" };
  }

  /** Wait for a full table; the match starts the moment the last seat is taken. */
  private joinMultiQueue(profileId: string, game: AnyGame, seats: number) {
    const key = queueKey(game.id, seats);
    const queue = this.queue(key);
    const entry: QueueEntry = { profileId, since: this.clock.now(), botOffered: false };
    queue.push(entry);
    if (queue.length >= seats) {
      const waiting = queue.splice(0, seats);
      return this.startMultiQueue(game, waiting, seats);
    }
    entry.timer = this.clock.setTimeout(() => {
      entry.timer = undefined;
      entry.botOffered = true;
      this.emitTo(profileId, "queue:botOffer", { gameId: game.id, seats });
    }, BOT_OFFER_MS);
    this.sendStatus(profileId, key, entry);
    this.broadcastWaiting(key, profileId);
    return { ok: true as const, state: "waiting" };
  }

  /** Starts a multi-seat match with these waiting players, bots in any empty seats. */
  private startMultiQueue(game: AnyGame, waiting: QueueEntry[], seats: number) {
    waiting.forEach((e) => e.timer?.cancel());
    const { players, bots } = fillWithBots(waiting.map((e) => e.profileId), seats);
    const m = this.start(game, players, bots, null);
    const bot = bots.length > 0;
    for (const e of waiting) this.emitTo(e.profileId, "queue:status", { gameId: game.id, seats, state: "matched", matchId: m.id, bot });
    return { ok: true as const, state: "matched", matchId: m.id };
  }

  leaveQueues(profileId: string) {
    for (const [key, queue] of this.queues) {
      const i = queue.findIndex((e) => e.profileId === profileId);
      if (i === -1) continue;
      queue[i].timer?.cancel();
      queue.splice(i, 1);
      const { gameId, seats } = parseQueueKey(key);
      this.emitTo(profileId, "queue:status", seats === 2 ? { gameId, state: "idle" } : { gameId, seats, state: "idle" });
      this.broadcastWaiting(key);
    }
  }

  acceptBot(profileId: string, level?: string) {
    for (const [key, queue] of this.queues) {
      const entry = queue.find((e) => e.profileId === profileId);
      if (!entry) continue;
      if (!entry.botOffered) return { ok: false as const, reason: "no bot offer yet" };
      const { gameId, seats } = parseQueueKey(key);
      const game = this.games.get(gameId)!;
      // A multi-seat accept starts the match for everyone waiting, bots in the rest.
      if (seats > 2) return this.startMultiQueue(game, queue.splice(0, seats), seats);
      queue.splice(queue.indexOf(entry), 1);
      const botSeat: Seat = randomInt(2) === 0 ? 0 : 1;
      const players: [string, string] = botSeat === 0 ? [BOT_PLAYER, profileId] : [profileId, BOT_PLAYER];
      const m = this.start(game, players, [botSeat], null, undefined, level);
      this.emitTo(profileId, "queue:status", { gameId, state: "matched", matchId: m.id, bot: true });
      return { ok: true as const, state: "matched", matchId: m.id };
    }
    // A player joined just before the bot was accepted: go to that match.
    const current = this.matches.activeFor(profileId)[0];
    if (current) return this.resume(profileId, current);
    return { ok: false as const, reason: "not in a queue" };
  }

  private resume(profileId: string, m: Match) {
    const bot = m.bots.length > 0;
    const seats = m.players.length > 2 ? { seats: m.players.length } : {};
    this.emitTo(profileId, "queue:status", { gameId: m.game.id, ...seats, state: "matched", matchId: m.id, bot });
    return { ok: true as const, state: "matched", matchId: m.id };
  }

  private queue(key: string) {
    let q = this.queues.get(key);
    if (!q) this.queues.set(key, (q = []));
    return q;
  }

  private statusPayload(key: string, entry: QueueEntry) {
    const { gameId, seats } = parseQueueKey(key);
    const base = {
      gameId,
      state: "waiting",
      since: entry.since,
      botOfferAt: entry.since + BOT_OFFER_MS,
      botOffered: entry.botOffered,
    };
    return seats === 2 ? base : { ...base, seats, waiting: this.queue(key).length };
  }

  private sendStatus(profileId: string, key: string, entry: QueueEntry) {
    this.emitTo(profileId, "queue:status", this.statusPayload(key, entry));
    const { gameId, seats } = parseQueueKey(key);
    if (entry.botOffered) this.emitTo(profileId, "queue:botOffer", seats === 2 ? { gameId } : { gameId, seats });
  }

  /** Tells everyone in a multi-seat queue how many are waiting now ("2 of 4 players"). */
  private broadcastWaiting(key: string, except?: string) {
    if (parseQueueKey(key).seats === 2) return;
    for (const e of this.queue(key)) if (e.profileId !== except) this.emitTo(e.profileId, "queue:status", this.statusPayload(key, e));
  }

  // ---- private rooms ----

  createRoom(profileId: string, gameId: unknown, rawStake?: unknown, rawSeats?: unknown) {
    const game = typeof gameId === "string" ? this.games.get(gameId) : undefined;
    if (!game) return { ok: false as const, reason: "unknown game" };
    const seats = this.seatsFor(game, rawSeats);
    if (seats === null) return { ok: false as const, reason: "that many players isn't available for this game" };
    const stake = rawStake == null ? null : rawStake;
    if (stake !== null && seats > 2) return { ok: false as const, reason: "4-player games can't be staked yet" };
    if (stake !== null) {
      if (!this.wallet) return { ok: false as const, reason: "staked rooms are off" };
      if (UNSTAKED_GAMES.has(game.id)) return { ok: false as const, reason: `${game.name} can't be staked` };
      const bad = this.wallet.checkStake(stake);
      if (bad) return { ok: false as const, reason: bad };
      if (this.wallet.balanceOf(profileId) < (stake as number)) return { ok: false as const, reason: "insufficient balance" };
      const limited = this.stakeLimits?.check([profileId], stake as number);
      if (limited) return { ok: false as const, reason: limited };
    }
    this.leaveQueues(profileId);
    this.leaveRoom(profileId);

    let code: string;
    do {
      code = Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    } while (this.rooms.has(code));
    const room: Room = {
      code,
      game,
      host: profileId,
      members: [{ profileId, ready: false }],
      matchId: null,
      lastMatchId: null,
      matchIds: [],
      createdAt: this.clock.now(),
      stake: stake as number | null,
      seats,
      startEarly: false,
    };
    this.rooms.set(code, room);
    this.enter(profileId, room);
    return { ok: true as const, room: this.roomPayload(room) };
  }

  joinRoom(profileId: string, rawCode: unknown) {
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    const room = this.rooms.get(code);
    if (!room) return { ok: false as const, reason: "no room with that code" };
    if (!room.members.some((x) => x.profileId === profileId)) {
      if (room.members.length >= room.seats) return { ok: false as const, reason: "room is full" };
      if (!this.canCover(room, profileId)) return { ok: false as const, reason: "insufficient balance" };
      const limited = this.stakeBlock(room, profileId);
      if (limited) return { ok: false as const, reason: limited };
      this.leaveQueues(profileId);
      this.leaveRoom(profileId);
      room.members.push({ profileId, ready: false });
      // Someone new during a "Start now" 3-2-1 isn't ready yet: it stops.
      this.syncCountdown(room);
    }
    this.enter(profileId, room);
    return { ok: true as const, room: this.roomPayload(room) };
  }

  setReady(profileId: string, ready: boolean) {
    const room = this.currentRoom(profileId);
    if (!room) return { ok: false as const, reason: "not in a room" };
    if (room.matchId) return { ok: false as const, reason: "match already started" };
    if (ready && this.matches.activeFor(profileId).length) return { ok: false as const, reason: "already in a match" };
    if (ready && !this.canCover(room, profileId)) return { ok: false as const, reason: "insufficient balance" };
    const limited = ready ? this.stakeBlock(room, profileId) : null;
    if (limited) return { ok: false as const, reason: limited };
    room.members.find((x) => x.profileId === profileId)!.ready = ready;
    this.syncCountdown(room);
    this.broadcastRoom(room);
    return { ok: true as const, room: this.roomPayload(room) };
  }

  /**
   * "Start now" in a room with more seats than members: the host starts the
   * 3-2-1 once at least 2 are in and all are ready, and bots take the empty seats.
   */
  startEarly(profileId: string) {
    const room = this.currentRoom(profileId);
    if (!room) return { ok: false as const, reason: "not in a room" };
    if (room.host !== profileId) return { ok: false as const, reason: "only the host can start" };
    if (room.seats <= 2) return { ok: false as const, reason: "this room starts when both are ready" };
    if (room.matchId) return { ok: false as const, reason: "match already started" };
    if (!this.canStart(room)) return { ok: false as const, reason: "everyone needs to be ready, with at least 2 players" };
    room.startEarly = true;
    this.syncCountdown(room);
    this.broadcastRoom(room);
    return { ok: true as const, room: this.roomPayload(room) };
  }

  /** Whether the host of a multi-seat room can press "Start now". */
  private canStart(room: Room) {
    return room.seats > 2 && !room.matchId && room.members.length >= 2 && room.members.every((x) => x.ready);
  }

  leaveRoom(profileId: string) {
    const room = this.currentRoom(profileId);
    if (!room) return;
    this.roomOf.delete(profileId);
    room.members = room.members.filter((x) => x.profileId !== profileId);
    this.io.in(profileRoom(profileId)).socketsLeave(roomChannel(room.code));
    room.countdown?.timer.cancel();
    room.countdown = undefined;
    room.startEarly = false;
    if (!room.members.length) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.host === profileId) room.host = room.members[0].profileId;
    room.members.forEach((x) => (x.ready = false));
    this.broadcastRoom(room);
  }

  room(code: string) {
    const room = this.rooms.get(code.trim().toUpperCase());
    return room ? this.roomPayload(room) : null;
  }

  /** Whether the profile has the balance for this room's stake (always, for a friendly room). */
  private canCover(room: Room, profileId: string) {
    return room.stake === null || (this.wallet?.balanceOf(profileId) ?? 0) >= room.stake;
  }

  /** Why this player can't stake in this room now (with whoever else is in it), or null. */
  private stakeBlock(room: Room, profileId: string): string | null {
    if (room.stake === null || !this.stakeLimits) return null;
    const others = room.members.map((x) => x.profileId).filter((p) => p !== profileId);
    return this.stakeLimits.check([profileId, ...others.slice(0, 1)], room.stake);
  }

  private currentRoom(profileId: string) {
    const code = this.roomOf.get(profileId);
    return code ? this.rooms.get(code) : undefined;
  }

  private enter(profileId: string, room: Room) {
    this.roomOf.set(profileId, room.code);
    this.io.in(profileRoom(profileId)).socketsJoin(roomChannel(room.code));
    this.broadcastRoom(room);
  }

  // ---- rematch ----

  private start(game: AnyGame, players: string[], bots: AnySeat[], room: string | null, escrowId?: string, botLevel?: string) {
    const m = this.matches.create({ game, players, botSeats: bots, botLevel, durable: escrowId !== undefined });
    if (escrowId) this.wallet?.bind(escrowId, m.id);
    if (room) {
      this.matchRooms.set(m.id, room);
      this.rooms.get(room)?.matchIds.push(m.id);
    }
    // No rematch handshake with more than 2 seats: "Play again" or "Back to room" instead.
    if (players.length > 2) return m;
    const staked = escrowId !== undefined;
    const botSeat = (bots[0] ?? null) as Seat | null;
    const pair = players as [string, string];
    this.rematches.set(m.id, { game, players: pair, botSeat, botLevel: m.botLevel, room, staked, ended: false, state: "open", wants: [], next: null });
    return m;
  }

  /** The rematch for a match the profile played, if the lobby started it. */
  private rematchFor(profileId: string, matchId: unknown) {
    const r = typeof matchId === "string" ? this.rematches.get(matchId) : undefined;
    return r && !r.staked && r.players.includes(profileId) ? r : undefined;
  }

  private rematchPayload(matchId: string, r: Rematch) {
    return { matchId, state: r.state, bot: r.botSeat !== null, wants: r.wants, next: r.next };
  }

  /** Whether the result card can offer a rematch, and where it stands. */
  rematchStatus(profileId: string, matchId: unknown) {
    const r = this.rematchFor(profileId, matchId);
    if (!r) return { ok: true as const, available: false };
    return { ok: true as const, available: true, ...this.rematchPayload(matchId as string, r) };
  }

  /**
   * Against the bot the next match starts at once. Against a player it is an
   * offer, and the match starts when the other player asks too. Seats swap
   * each time so the other side moves first.
   */
  requestRematch(profileId: string, matchId: unknown) {
    const r = this.rematchFor(profileId, matchId);
    if (!r) return { ok: false as const, reason: "no rematch for this match" };
    const id = matchId as string;
    if (r.state === "matched") return { ok: true as const, state: r.state, matchId: r.next };
    if (!r.ended) return { ok: false as const, reason: "match is still live" };
    if (r.state !== "open" && r.state !== "offered") return { ok: false as const, reason: `rematch ${r.state}` };
    if (!r.wants.includes(profileId)) r.wants.push(profileId);

    const humans = r.players.filter((_, seat) => seat !== r.botSeat);
    if (!humans.every((p) => r.wants.includes(p))) {
      r.state = "offered";
      this.broadcastRematch(id, r);
      return { ok: true as const, state: r.state };
    }
    if (humans.some((p) => this.matches.activeFor(p).length)) {
      r.wants = r.wants.filter((p) => p !== profileId);
      return { ok: false as const, reason: "already in a match" };
    }

    humans.forEach((p) => this.leaveQueues(p));
    const players: [string, string] = [r.players[1], r.players[0]];
    const botSeat: Seat | null = r.botSeat === null ? null : r.botSeat === 0 ? 1 : 0;
    const room = r.room ? this.rooms.get(r.room) : undefined;
    const keepRoom = room && !room.matchId && humans.every((p) => room.members.some((x) => x.profileId === p));
    const m = this.start(r.game, players, botSeat === null ? [] : [botSeat], keepRoom ? room.code : null, undefined, r.botLevel);
    r.state = "matched";
    r.next = m.id;
    if (keepRoom) {
      room.countdown?.timer.cancel();
      room.countdown = undefined;
      room.matchId = m.id;
      room.members.forEach((x) => (x.ready = false));
      this.broadcastRoom(room);
    }
    this.broadcastRematch(id, r);
    return { ok: true as const, state: r.state, matchId: m.id };
  }

  /** Take back your own offer, or turn down the other player's. */
  cancelRematch(profileId: string, matchId: unknown) {
    const r = this.rematchFor(profileId, matchId);
    if (!r) return { ok: false as const, reason: "no rematch for this match" };
    if (r.state !== "offered") return { ok: true as const, state: r.state };
    const mine = r.wants.includes(profileId);
    r.wants = r.wants.filter((p) => p !== profileId);
    r.state = mine ? "open" : "declined";
    this.broadcastRematch(matchId as string, r);
    return { ok: true as const, state: r.state };
  }

  private broadcastRematch(matchId: string, r: Rematch) {
    const payload = this.rematchPayload(matchId, r);
    for (const p of new Set(r.players)) if (p !== BOT_PLAYER) this.emitTo(p, "rematch:update", payload);
  }

  /**
   * Starts the 3-2-1 when every seat is filled and ready (or the host chose
   * "Start now" and everyone in is ready), and stops it as soon as that changes.
   */
  private syncCountdown(room: Room) {
    const enough = room.members.length === room.seats || (room.startEarly && room.members.length >= 2);
    const allReady = !room.matchId && enough && room.members.every((x) => x.ready);
    if (allReady && !room.countdown) {
      room.countdown = {
        endsAt: this.clock.now() + ROOM_COUNTDOWN_MS,
        timer: this.clock.setTimeout(() => this.startRoomMatch(room), ROOM_COUNTDOWN_MS),
      };
    } else if (!allReady && room.countdown) {
      room.countdown.timer.cancel();
      room.countdown = undefined;
    }
    if (!room.countdown) room.startEarly = false;
  }

  private startRoomMatch(room: Room) {
    room.countdown = undefined;
    room.startEarly = false;
    if (this.rooms.get(room.code) !== room) return;
    if (room.seats > 2) return this.startMultiRoomMatch(room);
    const players = room.members.map((x) => x.profileId) as [string, string];
    // Someone who got into another match meanwhile is no longer ready.
    const busy = players.filter((p) => this.matches.activeFor(p).length);
    if (busy.length) {
      room.members.forEach((x) => busy.includes(x.profileId) && (x.ready = false));
    } else {
      // Host sits first in the room list; seats are still drawn at random.
      if (randomInt(2) === 1) players.reverse();
      let escrowId: string | undefined;
      if (room.stake !== null) {
        // Limits again at the last moment: another room may have used up a daily limit.
        const blocked = room.members.map((x) => [x, this.stakeBlock(room, x.profileId)] as const).filter(([, why]) => why);
        if (blocked.length) {
          for (const [x, why] of blocked) {
            x.ready = false;
            this.emitTo(x.profileId, "room:error", { reason: why });
          }
          this.broadcastRoom(room);
          return;
        }
        const held = this.wallet?.hold(players, room.stake);
        if (!held?.ok) {
          // A balance dropped since ready (another room's stake): back to the ready check.
          for (const x of room.members) {
            if (this.canCover(room, x.profileId)) continue;
            x.ready = false;
            this.emitTo(x.profileId, "room:error", { reason: "insufficient balance" });
          }
          this.broadcastRoom(room);
          return;
        }
        escrowId = held.escrow.id;
      }
      room.matchId = this.start(room.game, players, [], room.code, escrowId).id;
    }
    this.broadcastRoom(room);
  }

  /** A multi-seat room match: never staked, all seats shuffled, bots in any empty ones. */
  private startMultiRoomMatch(room: Room) {
    const humans = room.members.map((x) => x.profileId);
    const busy = humans.filter((p) => this.matches.activeFor(p).length);
    if (busy.length) {
      room.members.forEach((x) => busy.includes(x.profileId) && (x.ready = false));
    } else {
      const { players, bots } = fillWithBots(humans, room.seats);
      room.matchId = this.start(room.game, players, bots, room.code).id;
    }
    this.broadcastRoom(room);
  }

  /** A match ended: rematches open for a while, and its room goes back to waiting. */
  private matchEnded(m: Match) {
    const r = this.rematches.get(m.id);
    if (r) {
      r.ended = true;
      r.timer = this.clock.setTimeout(() => {
        this.rematches.delete(m.id);
        if (r.state === "open" || r.state === "offered") {
          r.state = "closed";
          this.broadcastRematch(m.id, r);
        }
      }, REMATCH_WINDOW_MS);
    }
    for (const room of this.rooms.values()) {
      if (room.matchId !== m.id) continue;
      room.matchId = null;
      room.lastMatchId = m.id;
      room.members.forEach((x) => (x.ready = false));
      this.broadcastRoom(room);
    }
  }

  private broadcastRoom(room: Room) {
    this.io.to(roomChannel(room.code)).emit("room:update", this.roomPayload(room));
  }

  private roomPayload(room: Room) {
    return {
      code: room.code,
      link: `/r/${room.code}`,
      gameId: room.game.id,
      gameName: room.game.name,
      host: room.host,
      seats: room.seats,
      stake: room.stake,
      prize: room.stake !== null && this.wallet ? this.wallet.payout(room.stake).prize : null,
      members: room.members.map((x) => ({
        profileId: x.profileId,
        name: this.identity.get(x.profileId)?.name ?? null,
        ready: x.ready,
        online: this.isOnline(x.profileId),
      })),
      state: room.matchId ? "playing" : room.countdown ? "countdown" : room.members.length < 2 ? "waiting" : "ready-check",
      matchId: room.matchId,
      // Time left rather than a timestamp, so client clock skew doesn't matter.
      countdownMs: room.countdown ? Math.max(0, room.countdown.endsAt - this.clock.now()) : null,
      // "Start now" for the host of a multi-seat room that isn't full or counting down yet.
      canStart: this.canStart(room) && !room.countdown,
    };
  }

  private emitTo(profileId: string, event: string, data: unknown) {
    this.io.to(profileRoom(profileId)).emit(event, data);
  }

  private isOnline(profileId: string) {
    return (this.io.sockets.adapter.rooms.get(profileRoom(profileId))?.size ?? 0) > 0;
  }
}

export function lobbyRoutes(lobby: Lobby): Router {
  const router = Router();

  router.get("/api/games", (_req, res) => {
    res.json(lobby.gameList());
  });

  router.get("/api/live", (req, res) => {
    res.json(lobby.liveMatches(typeof req.query.game === "string" ? req.query.game : undefined));
  });

  // The /r/<code> page looks the room up before joining it.
  router.get("/api/rooms/:code", (req, res) => {
    const room = lobby.room(req.params.code);
    if (!room) {
      res.status(404).json({ error: "room not found" });
      return;
    }
    res.json(room);
  });

  // The room a match was started from, so its result card can link back.
  router.get("/api/matches/:id/room", (req, res) => {
    const room = lobby.roomOfMatch(req.params.id);
    if (!room) {
      res.status(404).json({ error: "not a room match" });
      return;
    }
    res.json({ code: room.code });
  });

  return router;
}
