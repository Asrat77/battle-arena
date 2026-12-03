import assert from "node:assert/strict";
import { test } from "node:test";
import { resultSummary } from "@/components/match/result";
import { HOME, ludo, YARD, type LudoState } from "@/engine/games/ludo";
import { ludoStatus, lastWords } from "./status";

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
