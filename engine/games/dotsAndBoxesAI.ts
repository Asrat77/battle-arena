// Dots and Boxes search bot: depth-limited alpha-beta (engine/bots) over a
// compact position rebuilt from the player view. Synchronous and deterministic:
// randomness only comes from the Rng the caller passes in, and effort is bounded
// by depth plus a node budget (never wall-clock time).
//
// Search shape: captures first; when nothing can be captured and a safe line
// exists (one that doesn't hand over a box) only safe lines are searched. The
// evaluation is the box difference, and once no safe lines are left it is
// replaced by an exact chain/loop endgame value (who must open what, and whether
// the opponent should keep or decline the last boxes of a chain).

import { chooseMove as kitChoose, scoreMoves as kitScore, type SearchGame, type SearchLevel } from "../bots";
import type { Rng, Seat } from "../types";
import type { DotsView } from "./dotsAndBoxes";

export type BotLevel = "easy" | "medium" | "hard";

/** `easy` is the original greedy bot (kept in dotsAndBoxes.ts); search levels start at medium. */
export const LEVELS: Record<Exclude<BotLevel, "easy">, SearchLevel> = {
  medium: { depth: 4, blunder: 0, nodes: 20_000 },
  hard: { depth: 8, blunder: 0, nodes: 150_000 },
};

const EDGES = 60;
const BOXES = 25;
const WIN = 1_000;
const SCALE = 10;

// Same layout as boxEdges() in dotsAndBoxes.ts (not imported: the two files import each other).
const boxEdges = (box: number) => {
  const r = Math.floor(box / 5), c = box % 5;
  return [r * 5 + c, (r + 1) * 5 + c, 30 + r * 6 + c, 31 + r * 6 + c];
};

// Boxes touching each edge.
const EDGE_BOXES: number[][] = Array.from({ length: EDGES }, () => []);
for (let b = 0; b < BOXES; b++) for (const e of boxEdges(b)) EDGE_BOXES[e].push(b);
const BOX_EDGES: number[][] = Array.from({ length: BOXES }, (_, b) => boxEdges(b));

interface Pos {
  drawn: Uint8Array;
  sides: Uint8Array;
  turn: number;
  scores: [number, number];
  left: number;
}

export function positionOf(view: DotsView, seat: Seat): Pos {
  const drawn = new Uint8Array(EDGES);
  const sides = new Uint8Array(BOXES);
  let left = 0;
  view.edges.forEach((e, i) => {
    if (e !== null) drawn[i] = 1;
    else left++;
  });
  for (let b = 0; b < BOXES; b++) for (const e of BOX_EDGES[b]) sides[b] += drawn[e];
  return { drawn, sides, turn: seat, scores: [view.scores[0], view.scores[1]], left };
}

function capturesOf(p: Pos, edge: number): number {
  let n = 0;
  for (const b of EDGE_BOXES[edge]) if (p.sides[b] === 3) n++;
  return n;
}

function play(p: Pos, edge: number): Pos {
  const drawn = p.drawn.slice();
  const sides = p.sides.slice();
  drawn[edge] = 1;
  let got = 0;
  for (const b of EDGE_BOXES[edge]) if (++sides[b] === 4) got++;
  const scores: [number, number] = [p.scores[0], p.scores[1]];
  scores[p.turn] += got;
  return { drawn, sides, turn: got ? p.turn : 1 - p.turn, scores, left: p.left - 1 };
}

// Best net result (boxes) for the player forced to open something when only
// chains and loops remain. `parts` is sorted, loops are stored negated.
const memo = new Map<string, number>();
function openValue(parts: number[]): number {
  if (parts.length === 0) return 0;
  const key = parts.join(",");
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  let best = -Infinity;
  for (let i = 0; i < parts.length; i++) {
    if (i > 0 && parts[i] === parts[i - 1]) continue;
    const rest = parts.slice(0, i).concat(parts.slice(i + 1));
    const v = openValue(rest);
    const n = Math.abs(parts[i]);
    // The opponent either takes everything and then has to open, or (long
    // chain / loop) keeps all but 2 (4) boxes and hands the mover the move.
    let opp = n + v;
    if (parts[i] < 0) opp = Math.max(opp, n - 8 - v);
    else if (n >= 3) opp = Math.max(opp, n - 4 - v);
    if (-opp > best) best = -opp;
  }
  memo.set(key, best);
  return best;
}

/** Chains (n) and loops (-n) if every open line belongs to a 2-sided box, else null. */
function components(p: Pos): number[] | null {
  const seen = new Uint8Array(BOXES);
  const parts: number[] = [];
  for (let start = 0; start < BOXES; start++) {
    if (p.sides[start] !== 2 || seen[start]) continue;
    let n = 0;
    let ends = 0;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const b = stack.pop() as number;
      n++;
      for (const e of BOX_EDGES[b]) {
        if (p.drawn[e]) continue;
        const nb = EDGE_BOXES[e].find((x) => x !== b);
        if (nb === undefined) ends++;
        else if (p.sides[nb] !== 2) return null;
        else if (!seen[nb]) {
          seen[nb] = 1;
          stack.push(nb);
        }
      }
    }
    parts.push(ends === 0 ? -n : n);
  }
  return parts.sort((a, b) => a - b);
}

function safeMoves(p: Pos): number[] {
  const out: number[] = [];
  for (let e = 0; e < EDGES; e++) {
    if (p.drawn[e]) continue;
    if (EDGE_BOXES[e].every((b) => p.sides[b] <= 1)) out.push(e);
  }
  return out;
}

interface GMove {
  edge: number;
}

const game: SearchGame<Pos, GMove> = {
  toMove: (p) => p.turn,
  isOver: (p) => p.left === 0,
  moves(p) {
    const caps: GMove[] = [];
    const safe: GMove[] = [];
    const rest: GMove[] = [];
    for (let e = 0; e < EDGES; e++) {
      if (p.drawn[e]) continue;
      if (capturesOf(p, e) > 0) caps.push({ edge: e });
      else if (EDGE_BOXES[e].every((b) => p.sides[b] <= 1)) safe.push({ edge: e });
      else rest.push({ edge: e });
    }
    if (caps.length) return caps.concat(safe.length ? [] : rest);
    if (safe.length) return safe;
    // Hand over the cheapest thing first.
    return rest.sort((a, b) => EDGE_BOXES[a.edge].reduce((s, x) => s + p.sides[x], 0) - EDGE_BOXES[b.edge].reduce((s, x) => s + p.sides[x], 0));
  },
  apply: (p, m) => play(p, m.edge),
  id: (m) => m.edge,
  eval(p, me) {
    const diff = p.scores[me] - p.scores[1 - me];
    if (p.left === 0) return diff > 0 ? WIN + diff : diff < 0 ? -WIN + diff : 0;
    let net = diff;
    let pending = 0;
    for (let b = 0; b < BOXES; b++) if (p.sides[b] === 3) pending++;
    if (pending) net += p.turn === me ? pending : -pending;
    else if (safeMoves(p).length === 0) {
      const parts = components(p);
      if (parts) net += p.turn === me ? openValue(parts) : -openValue(parts);
    }
    return net * SCALE;
  },
};

/** Score every open line for `seat` at the given depth (higher is better). */
export function scoreMoves(view: DotsView, seat: Seat, depth: number, nodes = Infinity): { edge: number; score: number }[] {
  return kitScore(game, positionOf(view, seat), { depth, nodes }).map((m) => ({ edge: m.move.edge, score: m.score }));
}

export function chooseMove(view: DotsView, seat: Seat, level: Exclude<BotLevel, "easy">, rng: Rng): number {
  return kitChoose(game, positionOf(view, seat), LEVELS[level], rng).edge;
}
