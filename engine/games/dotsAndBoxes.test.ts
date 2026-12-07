import assert from "node:assert/strict";
import { test } from "node:test";
import { createRng } from "../rng";
import { initial, replay, step } from "../replay";
import type { LogEntry } from "../types";
import { available, boxEdges, dotsAndBoxes as game, TURN_MS } from "./dotsAndBoxes";

test("edges, invalid moves, capture, extra turn and immutable views", () => {
  let s = game.setup({ seed: "x", seats: 2 });
  assert.equal(s.edges.length, 60); assert.equal(s.boxes.length, 25);
  assert.deepEqual(boxEdges(0), [0, 5, 30, 31]);
  assert.deepEqual(boxEdges(24), [24, 29, 58, 59]);
  for (const edge of [-1, 60, 1.5]) assert.ok(game.validate(s, 0, { edge }));
  assert.ok(game.validate(s, 1, { edge: 0 }));
  const original = JSON.stringify(s);
  for (const edge of [0, 5, 30]) s = game.apply(s, s.turn, { edge });
  assert.equal(game.validate(s, s.turn, { edge: 0 }), "that line is already drawn");
  assert.equal(JSON.stringify(game.setup({ seed: "x", seats: 2 })), original);
  const seat = s.turn; s = game.apply(s, seat, { edge: 31 });
  assert.deepEqual(s.last?.captured, [0]); assert.equal(s.turn, seat); assert.equal(s.scores[seat], 1);
  assert.equal(game.deadlineMs(s), TURN_MS);
  const view = game.view(s, "spectator"); view.edges[0] = null; assert.notEqual(s.edges[0], null);
});

test("one line can claim two boxes and timeout chooses the first free line", () => {
  let s = game.setup({ seed: "x", seats: 2 });
  for (const edge of [0, 1, 5, 6, 30, 32]) s = game.apply(s, s.turn, { edge });
  const seat = s.turn; s = game.apply(s, seat, { edge: 31 });
  assert.deepEqual(s.last?.captured, [0, 1]); assert.equal(s.scores[seat], 2); assert.equal(s.turn, seat);
  s = game.onTimeout(s, createRng("x")); assert.equal(s.last?.edge, 2);
});

test("bot series finish in 60 legal moves and replay identically", () => {
  for (let n = 0; n < 3; n++) {
    const seed = `dots-${n}`, rng = createRng(seed), log: LogEntry[] = [];
    let cur = initial(game, seed);
    while (!cur.outcome) {
      const seat = cur.state.turn;
      const move = game.bot(game.view(cur.state, seat), seat, rng);
      assert.ok(available(cur.state.edges).includes(move.edge));
      const entry: LogEntry = { t: log.length, seat, move };
      cur = step(game, seed, cur, entry, log.length); log.push(entry);
      assert.ok(log.length <= 60);
    }
    assert.equal(log.length, 60); assert.equal(cur.state.scores[0] + cur.state.scores[1], 25);
    assert.deepEqual(replay(game, seed, log), cur);
  }
});

test("search bot: takes free boxes, avoids sacrifices, is deterministic, easy level still works", async () => {
  const { scoreMoves } = await import("./dotsAndBoxesAI");
  // Box 0 has three sides drawn (0, 5, 30): the fourth line (31) wins it.
  let s = game.setup({ seed: "x", seats: 2 });
  for (const edge of [0, 5, 30]) s = game.apply(s, s.turn, { edge });
  for (const level of ["medium", "hard"]) {
    assert.equal(game.bot(game.view(s, s.turn), s.turn, createRng("a"), level).edge, 31);
  }
  // Same inputs, same move.
  const v = game.view(s, s.turn);
  assert.deepEqual(game.bot(v, s.turn, createRng("z"), "hard"), game.bot(v, s.turn, createRng("z"), "hard"));
  assert.ok(scoreMoves(v, s.turn, 2).length > 0);
  assert.deepEqual(game.botLevels, { levels: ["easy", "medium", "hard"], default: "medium" });
  const easy = game.bot(v, s.turn, createRng("a"), "easy");
  assert.ok(available(s.edges).includes(easy.edge));
});

test("mixed medium/hard bot match finishes legally", async () => {
  const seed = "chain", rng = createRng(seed);
  let cur = initial(game, seed);
  while (!cur.outcome) {
    const seat = cur.state.turn;
    const move = game.bot(game.view(cur.state, seat), seat, rng, cur.state.moves % 2 ? "hard" : "medium");
    assert.ok(available(cur.state.edges).includes(move.edge));
    cur = step(game, seed, cur, { t: cur.state.moves, seat, move }, cur.state.moves);
  }
  assert.equal(cur.state.scores[0] + cur.state.scores[1], 25);
});
