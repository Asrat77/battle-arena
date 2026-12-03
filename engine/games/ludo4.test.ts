// 4-player Ludo: start squares, captures and blocks across every pair of seats,
// players going out (forfeit and the missed-turn rule), placings, and whole
// bot games. 2-player rules stay in ludo.test.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canonical } from "../canonical";
import { replay, initial, step } from "../replay";
import { createRng } from "../rng";
import type { AnySeat, LogEntry, Rng } from "../types";
import { AFK_TURNS, dieAt, HOME, loopSquare, ludo, moveScore, rules, rules4, rulesFor, SAFE, startOf, TOKENS, YARD, type LudoState } from "./ludo";

const SEATS = [0, 1, 2, 3] as const;
const fresh = (seed = "ludo4") => ludo.setup({ seed, seats: 4 });
const yard = () => Array(TOKENS).fill(YARD);
const done = () => Array(TOKENS).fill(HOME);
/** A seed whose first rolls are `rolls`, found by search, so tests can steer the dice. */
function seedWith(rolls: number[]): string {
  for (let i = 0; i < 2_000_000; i++) {
    const seed = `ludo4-${i}`;
    if (rolls.every((d, n) => dieAt(seed, n) === d)) return seed;
  }
  throw new Error(`no seed for ${rolls}`);
}
/** A seed with no 6 in the first `n` rolls. */
function seedWithout6(n: number): string {
  for (let i = 0; ; i++) {
    const seed = `quiet-${i}`;
    if (Array.from({ length: n }, (_, k) => dieAt(seed, k)).every((d) => d !== 6)) return seed;
  }
}
const timeout = (t: number): LogEntry => ({ t, seat: "system", move: { type: "timeout" } });
const forfeit = (t: number, seat: AnySeat): LogEntry => ({ t, seat: "system", move: { type: "forfeit", seat } });

/** Progress values so that `a` lands on square `q` with a 3 and `b` stands on `q`, or null if q does not suit both. */
function meeting(a: AnySeat, b: AnySeat, q: number): { pa: number; pb: number } | null {
  const pa = (q - startOf(4, a) + 52) % 52 - 3;
  const pb = (q - startOf(4, b) + 52) % 52;
  return pa >= 0 && pa + 3 <= 50 && pb <= 50 && !SAFE.includes(q) ? { pa, pb } : null;
}
function meetingFor(a: AnySeat, b: AnySeat) {
  for (let q = 0; q < 52; q++) {
    const m = meeting(a, b, q);
    if (m) return { q, ...m };
  }
  throw new Error("no square");
}

describe("4-seat board", () => {
  test("setup gives four seats, all in the yard, with no one out", () => {
    const s = fresh();
    assert.equal(s.seats, 4);
    assert.deepEqual(s.tokens, [yard(), yard(), yard(), yard()]);
    assert.deepEqual(s.out, []);
    assert.deepEqual(s.missed, [0, 0, 0, 0]);
    const v = ludo.view(s, "spectator");
    assert.equal(v.seats, 4);
    assert.deepEqual(v.out, []);
    assert.deepEqual(v.missed, [0, 0, 0, 0]);
    assert.ok(!JSON.stringify(v).includes(s.seed));
  });

  test("start squares are 0, 13, 26, 39, and each seat turns into its lane after 51 squares", () => {
    assert.deepEqual(SEATS.map((x) => startOf(4, x)), [0, 13, 26, 39]);
    assert.deepEqual([0, 1].map((x) => startOf(2, x as AnySeat)), [0, 26]);
    assert.throws(() => startOf(2, 2));
    for (const x of SEATS) {
      assert.equal(loopSquare(x, 0, 4), startOf(4, x));
      assert.equal(loopSquare(x, 50, 4), (startOf(4, x) + 50) % 52, "last loop square, just before its own start");
      assert.equal((loopSquare(x, 50, 4)! + 2) % 52, startOf(4, x));
      assert.equal(loopSquare(x, 51, 4), null, "home lane");
      assert.equal(loopSquare(x, YARD, 4), null);
    }
    // Every start square is safe.
    for (const x of SEATS) assert.ok(SAFE.includes(startOf(4, x)));
  });

  test("a 6 brings a pawn out on the seat's own start square", () => {
    const seed = seedWith([6]);
    for (const x of SEATS) {
      const s = ludo.apply({ ...fresh(seed), turn: x }, x, { type: "roll" });
      assert.equal(s.tokens[x][0], 0);
      assert.equal(loopSquare(x, s.tokens[x][0], 4), startOf(4, x));
    }
  });
});

describe("captures and blocks between every pair of seats", () => {
  const seed = seedWith([3]);
  for (const a of SEATS) {
    for (const b of SEATS) {
      if (a === b) continue;
      test(`seat ${a} captures a lone pawn of seat ${b}, but not a pair`, () => {
        const { pa, pb } = meetingFor(a, b);
        const tokens = [yard(), yard(), yard(), yard()];
        tokens[a] = [pa, HOME, HOME, HOME];
        tokens[b] = [pb, YARD, YARD, YARD];
        const s: LudoState = { ...fresh(seed), turn: a, tokens };
        const hit = ludo.apply(s, a, { type: "roll" });
        assert.equal(hit.last?.captured, 1);
        assert.deepEqual(hit.tokens[b], yard());
        assert.equal(hit.turn, a, "a capture earns another roll");

        const pair = tokens.map((t) => t.slice());
        pair[b] = [pb, pb, YARD, YARD];
        const blocked = ludo.apply({ ...s, tokens: pair }, a, { type: "roll" });
        assert.equal(blocked.last?.captured, 0);
        assert.deepEqual(blocked.tokens[b], [pb, pb, YARD, YARD]);
        assert.equal(blocked.turn, (a + 1) % 4);
      });
    }
  }

  test("landing where two opponents each have a lone pawn sends both back", () => {
    // Square 5 (unsafe): seat 0 from progress 2 with a 3; seat 1 progress 44, seat 2 progress 31.
    const tokens = [[2, HOME, HOME, HOME], [44, YARD, YARD, YARD], [31, YARD, YARD, YARD], yard()];
    assert.equal(loopSquare(1, 44, 4), 5);
    assert.equal(loopSquare(2, 31, 4), 5);
    const s = ludo.apply({ ...fresh(seedWith([3])), tokens }, 0, { type: "roll" });
    assert.equal(s.last?.captured, 2);
    assert.deepEqual(s.tokens[1], yard());
    assert.deepEqual(s.tokens[2], yard());
  });

  test("the bot sends back the opponent closest to home first", () => {
    // With a 3: pawn 0 goes further but hits seat 3's pawn just out of its yard (progress 4);
    // pawn 1 hits seat 1's pawn at progress 45, nearly home. The bot picks pawn 1.
    const tokens = [[40, 3, HOME, HOME], [45, YARD, YARD, YARD], yard(), [4, YARD, YARD, YARD]];
    assert.equal(loopSquare(0, 43, 4), loopSquare(3, 4, 4));
    assert.equal(loopSquare(0, 6, 4), loopSquare(1, 45, 4));
    assert.ok(moveScore(tokens, 0, 1, 3) > moveScore(tokens, 0, 0, 3));
    const view = ludo.view({ ...fresh(), tokens, dice: 3 }, 0);
    const rng: Rng = { next: () => 0.99, int: () => 0, pick: (x) => x[0] };
    assert.deepEqual(ludo.bot(view, 0, rng), { type: "move", token: 1 });
  });
});

describe("going out", () => {
  test("turns go clockwise and skip seats that are out", () => {
    const seed = seedWithout6(8);
    let cur = initial(ludo, seed, 4);
    cur = step(ludo, seed, cur, forfeit(0, 1), 0);
    assert.deepEqual(ludo.outSeats!(cur.state), [1]);
    const order: AnySeat[] = [];
    for (let i = 1; i <= 6; i++) {
      order.push(cur.state.turn);
      cur = step(ludo, seed, cur, { t: i, seat: cur.state.turn, move: { type: "roll" } }, i);
    }
    assert.deepEqual(order, [0, 2, 3, 0, 2, 3]);
  });

  test("a forfeit takes the seat's pawns off the board, keeps pawns home, and passes the turn if it was theirs", () => {
    const tokens = [[5, 20, HOME, YARD], [10, 51, HOME, YARD], yard(), yard()];
    const s = ludo.forfeit!({ ...fresh(), tokens, dice: 4, sixes: 1 }, 0);
    assert.deepEqual(s.tokens[0], [YARD, YARD, HOME, YARD]);
    assert.deepEqual(s.tokens[1], tokens[1]);
    assert.deepEqual(s.out, [0]);
    assert.equal(s.turn, 1);
    assert.equal(s.dice, null);
    assert.equal(s.sixes, 0);
    assert.equal(ludo.outcome(s), null);
    // Not their turn: the turn stays put.
    const other = ludo.forfeit!({ ...fresh(), tokens, dice: 4 }, 2);
    assert.equal(other.turn, 0);
    assert.equal(other.dice, 4);
  });

  test("with one seat left in play, it wins; placings rank the later out higher", () => {
    const log = [forfeit(0, 2), forfeit(1, 0), forfeit(2, 3)];
    const { outcome } = replay(ludo, "last", log, 4);
    assert.deepEqual(outcome, { winner: 1, draw: false, reason: "last one in play", placings: [1, 3, 0, 2] });
  });

  test("three timed-out turns in a row put a player out", () => {
    const seed = seedWithout6(20);
    let cur = initial(ludo, seed, 4);
    const log: LogEntry[] = [];
    const push = (e: LogEntry) => { cur = step(ludo, seed, cur, e, log.length); log.push(e); };
    // Seat 0 times out every turn; the others roll.
    for (let round = 0; round < AFK_TURNS; round++) {
      assert.equal(cur.state.turn, 0);
      push(timeout(log.length));
      assert.equal(cur.state.missed[0], round + 1);
      if (round < AFK_TURNS - 1) for (const x of [1, 2, 3] as const) push({ t: log.length, seat: x, move: { type: "roll" } });
    }
    assert.deepEqual(cur.state.out, [0]);
    assert.equal(cur.state.turn, 1);
    assert.equal(cur.outcome, null);
    assert.equal(cur.state.rolls, (AFK_TURNS - 1) * 4, "the third timeout puts the seat out instead of rolling");
  });

  test("a move of their own resets the count, and a turn with two timeouts counts once", () => {
    const seed = seedWithout6(20);
    let s: LudoState = fresh(seed);
    s = ludo.onTimeout(s, createRng("x"));
    assert.equal(s.missed[0], 1);
    s = { ...s, turn: 0, lapsed: false };
    s = ludo.onTimeout(s, createRng("x"));
    assert.equal(s.missed[0], 2);
    s = ludo.apply({ ...s, turn: 0, lapsed: false }, 0, { type: "roll" });
    assert.equal(s.missed[0], 0);

    // Two pawns out, so the roll waits for a pick; both halves of the turn time out.
    const two: LudoState = { ...fresh(seedWith([3])), tokens: [[5, 9, YARD, YARD], yard(), yard(), yard()] };
    const rolled = ludo.onTimeout(two, createRng("x"));
    assert.equal(rolled.dice, 3);
    const moved = ludo.onTimeout(rolled, createRng("x"));
    assert.equal(moved.turn, 1);
    assert.deepEqual(moved.missed, [1, 0, 0, 0]);
  });

  test("with 2 seats timeouts are never counted and nobody goes out", () => {
    let s = ludo.setup({ seed: seedWithout6(10), seats: 2 });
    for (let i = 0; i < 8; i++) s = ludo.onTimeout(s, createRng("x"));
    assert.deepEqual(s.missed, [0, 0]);
    assert.deepEqual(s.out, []);
    assert.equal(ludo.outcome(s), null);
  });
});

describe("outcome and placings", () => {
  test("the first seat with all pawns home wins; the rest by pawns home, progress, then turn order after the winner", () => {
    const tokens = [
      [HOME, 10, YARD, YARD], // 1 home
      [HOME, HOME, 3, YARD], // 2 home
      done(), // winner
      [HOME, 10, YARD, YARD], // 1 home, same progress as seat 0
    ];
    const s: LudoState = { ...fresh(), tokens };
    assert.deepEqual(ludo.outcome(s), { winner: 2, draw: false, reason: "all pawns home", placings: [2, 1, 3, 0] });
    // More progress breaks the tie.
    const ahead = tokens.map((t) => t.slice());
    ahead[0] = [HOME, 11, YARD, YARD];
    assert.deepEqual(ludo.outcome({ ...s, tokens: ahead })?.placings, [2, 1, 0, 3]);
    // Out seats come last, latest out first.
    const gone = { ...s, out: [3, 0] as AnySeat[] };
    assert.deepEqual(ludo.outcome(gone)?.placings, [2, 1, 0, 3]);
    assert.equal(ludo.view(s, 0).phase, "over");
    assert.deepEqual(ludo.activeSeats(s), []);
  });

  test("2-seat outcomes carry no placings", () => {
    const s = { ...ludo.setup({ seed: "x", seats: 2 }), tokens: [done(), yard()] };
    assert.deepEqual(ludo.outcome(s), { winner: 0, draw: false, reason: "all pawns home" });
  });
});

describe("rules text", () => {
  test("the 4-player rules keep the shared lines and add how the match ends and how you go out", () => {
    assert.equal(rulesFor(2), rules);
    assert.equal(rulesFor(4), rules4);
    assert.deepEqual(rules4.slice(0, rules.length - 1), rules.slice(0, -1));
    assert.ok(rules4.some((l) => /three turns in a row/.test(l)));
  });
});

/** Four bots, each with its own rng stream; a refused bot move becomes a timeout. */
function botGame(seed: string): LogEntry[] {
  const rngs = SEATS.map((x) => createRng(`${seed}:bot:${x}`));
  let cur = initial(ludo, seed, 4);
  const log: LogEntry[] = [];
  while (!cur.outcome) {
    assert.ok(log.length < 5_000, `${seed} did not finish`);
    const seat = ludo.activeSeats(cur.state)[0];
    let entry = timeout(log.length);
    if (seat !== undefined) {
      const move = ludo.bot(ludo.view(cur.state, seat), seat, rngs[seat]);
      if (ludo.validate(cur.state, seat, move) === null) entry = { t: log.length, seat, move };
    }
    cur = step(ludo, seed, cur, entry, log.length);
    log.push(entry);
  }
  return log;
}

describe("whole 4-bot games", () => {
  test("200 seeded games all end, with placings for every seat, and replay the same", () => {
    const lengths: number[] = [];
    const wins = [0, 0, 0, 0];
    for (let i = 0; i < 200; i++) {
      const seed = `four-${i}`;
      const log = botGame(seed);
      const a = replay(ludo, seed, log, 4);
      assert.equal(canonical(a), canonical(replay(ludo, seed, structuredClone(log), 4)));
      assert.equal(a.outcome?.reason, "all pawns home");
      assert.deepEqual(a.outcome?.placings?.slice().sort(), [0, 1, 2, 3]);
      wins[a.outcome!.winner!] += 1;
      lengths.push(log.length);
    }
    lengths.sort((x, y) => x - y);
    const median = (lengths[99] + lengths[100]) / 2;
    const max = lengths.at(-1)!;
    console.log(`4-bot Ludo, 200 games: log entries median ${median}, min ${lengths[0]}, max ${max}; wins by seat ${wins.join("/")}`);
    assert.ok(max < 2_000, `longest game ${max}`);
    assert.ok(wins.every((w) => w > 20), `wins by seat ${wins}`);
  });

  test("a game with a player out early still ends with that player last", () => {
    const seed = "four-out";
    let cur = initial(ludo, seed, 4);
    cur = step(ludo, seed, cur, forfeit(0, 2), 0);
    const rngs = SEATS.map((x) => createRng(`${seed}:bot:${x}`));
    for (let i = 1; !cur.outcome; i++) {
      assert.ok(i < 5_000);
      const seat = ludo.activeSeats(cur.state)[0]!;
      assert.notEqual(seat, 2);
      cur = step(ludo, seed, cur, { t: i, seat, move: ludo.bot(ludo.view(cur.state, seat), seat, rngs[seat]) }, i);
    }
    assert.equal(cur.outcome.placings?.at(-1), 2);
    assert.deepEqual(cur.state.tokens[2], yard());
  });
});
