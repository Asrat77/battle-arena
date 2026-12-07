// Writes rl/gebeta/fixtures/search.txt: root scores of the TypeScript alpha-beta
// (engine/games/gebetaAI.ts) that the C port in gebeta_search.h must reproduce.
//   npx tsx rl/gebeta/genSearchFixture.ts
// Line format: <seat> <depth> <nodes> <14 board slots> | <pit>:<score> ...
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRng } from "../../engine/rng";
import { legalPits, sow } from "../../engine/games/gebeta";
import { LEVELS, scoreMoves } from "../../engine/games/gebetaAI";
import type { Seat } from "../../engine/types";

export function buildFixture(): string {
const lines: string[] = [];
function add(board: readonly number[], seat: Seat, depth: number, nodes: number) {
  const s = scoreMoves(board, seat, depth, nodes);
  lines.push(`${seat} ${depth} ${nodes} ${board.join(" ")} | ${s.map((m) => `${m.pit}:${m.score}`).join(" ")}`);
}

// Positions recorded for the bot kit (depth 5, unlimited nodes).
const golden: { board: number[]; seat: Seat }[] = JSON.parse(
  readFileSync(new URL("../../engine/bots/fixtures/gebeta-golden.json", import.meta.url), "utf8"),
);
for (const e of golden) add(e.board, e.seat, 5, 1_000_000_000);

// Random playouts, scored at the easy and medium settings (node budgets included).
const rng = createRng("rl-search-fixture");
for (let g = 0; g < 60; g++) {
  let board: number[] = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];
  let seat: Seat = 0;
  for (let ply = 0; ply < 80; ply++) {
    const legal = legalPits(board, seat);
    if (legal.length === 0) break;
    if (ply % 7 === 3) {
      add(board, seat, LEVELS.easy.depth, LEVELS.easy.nodes);
      add(board, seat, LEVELS.medium.depth, LEVELS.medium.nodes);
      add(board, seat, 3, 40); // tiny budget: exercises the cut-off path
    }
    const r = sow(board, seat, rng.pick(legal));
    board = r.board;
    seat = r.extraTurn ? seat : seat === 0 ? 1 : 0;
  }
}
return lines.join("\n") + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = buildFixture();
  writeFileSync(new URL("./fixtures/search.txt", import.meta.url), text);
  console.log(`wrote ${text.split("\n").length - 1} positions`);
}
