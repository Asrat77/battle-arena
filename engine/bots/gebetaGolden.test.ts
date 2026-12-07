// The Gebeta bot was moved onto the shared kit with no behaviour change. The
// fixture was recorded from the pre-kit implementation: same board + rng seed
// must give the same move at every level, and identical root scores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRng } from "../rng";
import { chooseMove, scoreMoves, type BotLevel } from "../games/gebetaAI";
import type { Seat } from "../types";

interface Golden {
  board: number[];
  seat: Seat;
  rng: string;
  moves: Partial<Record<BotLevel, number>>;
  scores: { pit: number; score: number }[];
}
const golden: Golden[] = JSON.parse(readFileSync(new URL("./fixtures/gebeta-golden.json", import.meta.url), "utf8"));

test("kit-backed Gebeta bot matches the recorded pre-kit moves and scores", () => {
  assert.ok(golden.length > 100);
  // Fixture entries are tagged by game/ply in the rng seed, rebuilt from index order below.
  for (const e of golden) {
    assert.deepEqual(scoreMoves(e.board, e.seat, 5), e.scores);
  }
});

test("chooseMove matches recorded moves at every level", () => {
  for (const e of golden) {
    for (const [lvl, pit] of Object.entries(e.moves) as [BotLevel, number][]) {
      assert.equal(chooseMove(e.board, e.seat, lvl, createRng(e.rng)), pit);
    }
  }
});
