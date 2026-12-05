import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { gebeta } from "../games/gebeta";
import type { LogEntry } from "../types";
import { checkLine, edgeCases, randomGames, transitionsFromLog, type Transition } from "./gebetaParity";

const SAMPLE = new URL("./sample.jsonl", import.meta.url);

describe("gebeta parity", () => {
  test("committed sample equals a fresh generation (regenerate it when the rules change on purpose)", () => {
    const lines = edgeCases().map((t) => JSON.stringify(t));
    randomGames(25, 1, (t) => lines.push(JSON.stringify(t)));
    assert.equal(readFileSync(SAMPLE, "utf8"), lines.join("\n") + "\n");
  });

  test("every sample line passes the validator", () => {
    readFileSync(SAMPLE, "utf8").trim().split("\n").forEach((l, i) => assert.equal(checkLine(l, i + 1), null));
  });

  test("validator reports the line number of a wrong transition", () => {
    const t = edgeCases()[0];
    const bad: Transition = { ...t, after: t.after.map((n, i) => (i === 6 ? n + 1 : n - (i === 7 ? 1 : 0))) };
    assert.match(checkLine(JSON.stringify(bad), 7)!, /^line 7:/);
  });

  test("edge cases cover the spec's three cases", () => {
    const by = (name: string) => edgeCases().find((t) => t.src === `edge:${name}`)!;
    // 13+ seeds: lap skips the opponent's store.
    const lap = by("lap-16-skips-opponent-store");
    assert.equal(lap.after[13], 0);
    assert.ok(lap.after[6] > 1);
    // Capture that empties a side ends the game.
    const cap = by("capture-empties-opponent-side");
    assert.ok(cap.captured > 0 && cap.over);
    // Extra turn on the final move: game over and the turn passes.
    const fin = by("extra-turn-on-final-move");
    assert.ok(fin.extraTurn && fin.over && fin.turn === 1);
  });

  test("a recorded log (with a timeout) converts to transitions that end on the engine's final board", () => {
    const log: LogEntry[] = [
      { t: 1, seat: 0, move: { pit: 2 } }, // 4 seeds from pit 2 land in the store: extra turn
      { t: 2, seat: 0, move: { pit: 0 } },
      { t: 3, seat: "system", move: { type: "timeout" } }, // seat 1, leftmost pit
    ];
    const ts = transitionsFromLog("m1", log);
    assert.equal(ts.length, 3);
    assert.equal(ts[0].extraTurn, true);
    assert.equal(ts[1].turn, 1);
    assert.equal(ts[2].timeout, true);
    assert.equal(ts[2].pit, 0);
    let s = gebeta.setup({ seed: "m1", seats: 2 });
    s = gebeta.apply(s, 0, { pit: 2 });
    s = gebeta.apply(s, 0, { pit: 0 });
    s = gebeta.onTimeout(s, { next: () => 0 } as never);
    assert.deepEqual(ts[2].after, s.board);
  });

  test("a 2,000-game random run validates", () => {
    let n = 0;
    randomGames(2000, 7, (t) => {
      n++;
      assert.equal(checkLine(JSON.stringify(t), n), null);
    });
  });
});
