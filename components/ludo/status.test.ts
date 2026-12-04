import assert from "node:assert/strict";
import { test } from "node:test";
import { resultSummary } from "@/components/match/result";
import { HOME, ludo, YARD, type LudoState } from "@/engine/games/ludo";
import { ludoStatus, lastWords, outWords } from "./status";

const names: [string, string] = ["Abebe", "Hana"];

const at = (seed: string, patch: Partial<LudoState> = {}): LudoState => ({ ...ludo.setup({ seed, seats: 2 }), ...patch });

test("a fresh match asks the first seat to roll", () => {
  const s = at("w");
  assert.equal(ludoStatus(ludo.view(s, 0), 0, names), "Your roll");
  assert.equal(ludoStatus(ludo.view(s, 1), 1, names), "Abebe to roll");
});

test("words for each kind of roll", () => {
  const base = { seat: 0 as const, die: 4, token: 0, from: 3, to: 7, captured: 0, auto: false, skipped: null };
  assert.equal(lastWords({ ...base }, 0, names), "You rolled 4");
  assert.equal(lastWords({ ...base, die: 6, from: YARD, to: 0 }, 1, names), "Abebe rolled a 6 and brought a pawn out");
  assert.equal(lastWords({ ...base, captured: 1 }, 0, names), "You rolled 4 and sent a pawn back to the yard");
  assert.equal(lastWords({ ...base, to: HOME }, 0, names), "You rolled 4 and got a pawn home");
  assert.equal(lastWords({ ...base, token: null, skipped: "no-move" }, 0, names), "You rolled 4 · no move");
  assert.equal(lastWords({ ...base, die: 6, token: null, skipped: "three-sixes" }, 1, names), "Abebe rolled a third 6 · turn lost");
});

test("picking a pawn is the viewer's job only on their own turn", () => {
  const s = at("w", { dice: 3, tokens: [[5, 9, YARD, YARD], [YARD, YARD, YARD, YARD]] });
  assert.equal(ludoStatus(ludo.view(s, 0), 0, names), "Pick a pawn");
  assert.equal(ludoStatus(ludo.view(s, 1), 1, names), "Abebe is picking a pawn");
});

test("the result card counts pawns home", () => {
  const s = at("w", { tokens: [[HOME, HOME, HOME, HOME], [HOME, 20, YARD, YARD]] });
  const outcome = ludo.outcome(s)!;
  const r = resultSummary({ gameId: "ludo", gameName: "Ludo", outcome, view: ludo.view(s, "spectator"), seat: 0, names, bots: [false, false], reveal: {} } as never);
  assert.equal(r.headline, "You bring all four pawns home");
  assert.deepEqual(r.score, [4, 1]);
});

const four = ["Abebe", "Hana", "Sol", "Bot"];

test("four seats speak in colours", () => {
  const s = ludo.setup({ seed: "w", seats: 4 });
  assert.equal(ludoStatus(ludo.view(s, 0), 0, four), "Your turn: roll");
  assert.equal(ludoStatus(ludo.view(s, 2), 2, four), "Blue to roll");
  const rolling = { ...s, turn: 1 as const, dice: 3 };
  assert.equal(ludoStatus(ludo.view(rolling, 1), 1, four), "Your turn: pick a pawn");
  assert.equal(ludoStatus(ludo.view(rolling, 3), 3, four), "Green is picking a pawn");
  const base = { seat: 3 as const, die: 4, token: 0, from: 3, to: 7, captured: 0, auto: false, skipped: null };
  assert.equal(lastWords({ ...base }, 0, four), "Yellow rolled 4");
  assert.equal(lastWords({ ...base, seat: 2, captured: 2 }, 2, four), "You rolled 4 and sent two pawns back to the yard");
});

test("a player who is out is told so, and the rest hear who left", () => {
  const s = { ...ludo.setup({ seed: "w", seats: 4 }), out: [3 as const] };
  assert.equal(ludoStatus(ludo.view(s, 3), 3, four), "You’re out · the match goes on");
  assert.deepEqual(outWords(ludo.view(s, 0), 0), ["Yellow is out"]);
  assert.deepEqual(outWords(ludo.view(s, 3), 3), ["You're out"]);
  assert.deepEqual(outWords(ludo.view(ludo.setup({ seed: "w", seats: 2 }), 0), 0), []);
});
