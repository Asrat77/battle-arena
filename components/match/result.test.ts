import assert from "node:assert/strict";
import { test } from "node:test";
import type { CtcView } from "@/engine/games/crackTheCode";
import type { GebetaView } from "@/engine/games/gebeta";
import { ticTacToe } from "@/engine/games/ticTacToe";
import { resultSummary, type ResultInput } from "./result";

const ctcView = (exact: number): CtcView => ({
  phase: "over",
  round: 9,
  mySecret: "4719",
  submitted: [true, true],
  myPending: null,
  history: [{ round: 9, guesses: [{ code: "3826", exact, present: 0 }, { code: "4719", exact: 4, present: 0 }] }],
  secrets: ["4719", "3825"],
});

const ctc = (over: Partial<ResultInput> = {}): ResultInput => ({
  gameId: "crack-the-code",
  gameName: "Crack the Code",
  outcome: { winner: 1, draw: false, reason: "cracked the code" },
  reveal: { secrets: ["4719", "3825"] },
  view: ctcView(3),
  seat: 0,
  names: ["Abebe", "ArenaBot"],
  bots: [false, true],
  ...over,
});

const gebetaView: GebetaView = {
  pits: [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ],
  stores: [29, 19],
  turn: 0,
  moves: 31,
  last: null,
  over: true,
  you: 0,
};

const gebeta = (over: Partial<ResultInput> = {}): ResultInput => ({
  gameId: "gebeta",
  gameName: "Gebeta",
  outcome: { winner: 0, draw: false, reason: "most seeds 29-19" },
  reveal: {},
  view: gebetaView,
  seat: 0,
  names: ["Abebe", "Hana"],
  bots: [false, false],
  ...over,
});

test("a Crack the Code loss to a bot says how close the viewer got", () => {
  const r = resultSummary(ctc());
  assert.equal(r.kind, "loss");
  assert.equal(r.icon, "robot");
  assert.equal(r.eyebrow, "Loss · Crack the Code");
  assert.equal(r.headline, "ArenaBot cracked it");
  assert.equal(r.detail, "Round 9 · you were 1 digit away");
  assert.deepEqual(r.secrets, ["4719", "3825"]);
});

test("a Crack the Code win and a shared crack", () => {
  const win = resultSummary(ctc({ outcome: { winner: 0, draw: false, reason: "cracked the code" } }));
  assert.equal(win.kind, "win");
  assert.equal(win.icon, "popper");
  assert.equal(win.headline, "You cracked it");
  const draw = resultSummary(ctc({ outcome: { winner: null, draw: true, reason: "both cracked the code" } }));
  assert.equal(draw.kind, "draw");
  assert.equal(draw.icon, "handshake");
  assert.equal(draw.detail, "Both cracked it in round 9");
});

test("round limit and setup timeouts read as plain words", () => {
  assert.equal(resultSummary(ctc({ outcome: { winner: null, draw: true, reason: "round limit" } })).headline, "Nobody cracked it");
  const timeout = resultSummary(ctc({ outcome: { winner: 0, draw: false, reason: "no secret set" }, view: null }));
  assert.equal(timeout.headline, "You win");
  assert.equal(timeout.detail, "ArenaBot didn’t lock a secret in time");
});

test("forfeits name who left", () => {
  const mine = resultSummary(ctc({ outcome: { winner: 1, draw: false, reason: "forfeit" } }));
  assert.equal(mine.headline, "You forfeited");
  assert.equal(mine.icon, "whiteflag");
  const theirs = resultSummary(gebeta({ outcome: { winner: 0, draw: false, reason: "forfeit" } }));
  assert.equal(theirs.headline, "Hana forfeited");
  assert.equal(theirs.detail, "You win by forfeit");
});

test("Gebeta shows the score and who out-seeded whom", () => {
  const r = resultSummary(gebeta());
  assert.equal(r.headline, "You out-seeded Hana");
  assert.equal(r.detail, "Board cleared after 31 moves");
  assert.deepEqual(r.score, [29, 19]);
  const lost = resultSummary(gebeta({ seat: 1 }));
  assert.equal(lost.headline, "Abebe out-seeded you");
  assert.equal(lost.icon, "brokenheart");
});

test("spectators get a neutral result", () => {
  const r = resultSummary(gebeta({ seat: "spectator" }));
  assert.equal(r.kind, "watched");
  assert.equal(r.eyebrow, "Final · Gebeta");
  assert.equal(r.headline, "Abebe out-seeded Hana");
});

test("Tic-Tac-Toe results show series scores, draws, spectators and forfeits", () => {
  const input: ResultInput = {
    gameId: "tic-tac-toe", gameName: "Tic-Tac-Toe", outcome: { winner: 0, draw: false, reason: "most boards won" },
    view: { ...ticTacToe.setup({ seed: "x", seats: 2 }), scores: [2, 0], history: [{}, {}] },
    reveal: {}, seat: 0, names: ["Alice", "Bob"], bots: [false, false],
  };
  const won = resultSummary(input);
  assert.equal(won.headline, "You win the series");
  assert.deepEqual(won.score, [2, 0]);
  assert.equal(won.detail, "2 boards played · 2–0 in board wins");
  assert.equal(resultSummary({ ...input, seat: "spectator" }).headline, "Alice wins the series");
  assert.equal(resultSummary({ ...input, outcome: { winner: null, draw: true, reason: "series draw" } }).headline, "Series drawn");
  const forfeit = resultSummary({ ...input, outcome: { winner: 1, draw: false, reason: "forfeit" } });
  assert.equal(forfeit.headline, "You forfeited");
  assert.deepEqual(forfeit.score, [2, 0], "forfeiting can override an unfinished series score");
});

import { multiResultSummary, ordinal } from "./result";

const four = (over: Partial<Parameters<typeof multiResultSummary>[0]> = {}) =>
  multiResultSummary({
    gameName: "Ludo",
    outcome: { winner: 2, draw: false, reason: "all four pawns home", placings: [2, 0, 3, 1] },
    seat: 0,
    names: ["Abebe", "Green bot", "Sara", "Yellow bot"],
    ...over,
  });

test("ordinals", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(ordinal), ["1st", "2nd", "3rd", "4th", "5th"]);
});

test("4 seats: the winner hears 'You won' with place 1", () => {
  const r = four({ seat: 2 });
  assert.equal(r.kind, "win");
  assert.equal(r.headline, "You won");
  assert.equal(r.place, 1);
});

test("4 seats: everyone else hears their place", () => {
  const r = four({ seat: 0 });
  assert.equal(r.kind, "loss");
  assert.equal(r.headline, "You came 2nd");
  assert.match(r.detail, /Sara wins/);
  assert.equal(four({ seat: 1 }).headline, "You came 4th");
  assert.deepEqual(r.placings, [2, 0, 3, 1]);
});

test("4 seats: a spectator hears who won", () => {
  const r = four({ seat: "spectator" });
  assert.equal(r.kind, "watched");
  assert.equal(r.headline, "Sara wins");
  assert.equal(r.place, null);
});

test("4 seats: a player who left reads 'You left'", () => {
  const r = four({ seat: 1, out: [1] });
  assert.equal(r.headline, "You left · 4th");
  assert.equal(r.kind, "loss");
});

test("4 seats: abandoned says everyone else left", () => {
  const r = four({ outcome: { winner: null, draw: true, reason: "abandoned", placings: [] }, seat: 0 });
  assert.equal(r.headline, "Match ended · everyone else left");
  assert.equal(r.place, null);
});
