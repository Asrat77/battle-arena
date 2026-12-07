// Integer-only inference for a PufferLib-trained Gebeta policy (no floats, no
// Math.exp, no clock, no randomness), so every machine and Node version gives
// the same move for the same position. The trainer's net is not a plain MLP:
//   x = enc . obs                       (15 -> H, no bias, no activation)
//   per MinGRU layer, c = W . x         (3H rows: hidden, gate, proj)
//     z = sig(gate); ht = hidden >= 0 ? hidden + 0.5 : sig(hidden)
//     h = state + (ht - state) * z; s = sig(proj); x = s*h + (1-s)*x
//   out = dec . x                       (7 rows: 6 pit logits, then the value)
// The trainer keeps h between a player's turns. A bot call has no memory, so
// we always start from h = 0 (see POLICY.md in rl/gebeta for the consequence).
//
// Fixed point: activations are Q12 (x / 4096). Each weight matrix has its own
// shift `s` (weights stored as round(w * 2^s)). The sigmoid is a table the
// exporter wrote into the file, read with integer linear interpolation.
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

export const POLICY_FORMAT = "gebeta-mingru-int-v1";
export const FRAC = 12; // activation fraction bits
export const ONE = 1 << FRAC;
export const OBS = 15;
export const ACTIONS = 6;
export const SIG_RANGE = 8; // table covers [-8, 8)
export const SIG_STEP_BITS = 8; // 256 Q12 units = 1/16 per table step
export const SIG_ENTRIES = (2 * SIG_RANGE * ONE >> SIG_STEP_BITS) + 1; // 257

export interface Matrix {
  /** Weights are round(w * 2^shift), row-major. */
  shift: number;
  w: number[];
}

export interface PolicyFile {
  format: typeof POLICY_FORMAT;
  /** Free text: where the weights came from (run id, commit). Part of the hash. */
  note: string;
  /** True for a randomly initialised stand-in. Never ship one. */
  dummy?: boolean;
  hidden: number;
  layers: number;
  enc: Matrix; // hidden x 15
  mingru: Matrix[]; // layers x (3*hidden x hidden)
  dec: Matrix; // 7 x hidden
  /** Sigmoid in Q12 at x = -8 + i/16, SIG_ENTRIES values. */
  sigmoid: number[];
}

/** Floor division by 2^k, exact for any integer below 2^53. */
const shr = (n: number, k: number): number => Math.floor(n / 2 ** k);
const rshift = (n: number, k: number): number => (k === 0 ? n : shr(n + 2 ** (k - 1), k));

/** `name:sha256` of the canonical file contents. Stored next to botLevel in the match record. */
export function policyId(p: PolicyFile, name = "gebeta-expert"): string {
  return `${name}:${bytesToHex(sha256(utf8ToBytes(JSON.stringify(p)))).slice(0, 16)}`;
}

export interface PolicyOut {
  /** Q12 logits for pits 0..5. */
  logits: number[];
  /** Q12 value estimate from the mover's side, about -1..1. */
  value: number;
}

function matVec(m: Matrix, rows: number, cols: number, x: readonly number[]): number[] {
  const out = new Array<number>(rows);
  for (let r = 0; r < rows; r++) {
    let acc = 0;
    const base = r * cols;
    for (let c = 0; c < cols; c++) acc += m.w[base + c] * x[c];
    out[r] = rshift(acc, m.shift);
  }
  return out;
}

function sig(t: readonly number[], x: number): number {
  const lim = SIG_RANGE * ONE;
  if (x <= -lim) return t[0];
  if (x >= lim - 1) return t[t.length - 1];
  const u = x + lim;
  const i = shr(u, SIG_STEP_BITS);
  const f = u - i * (1 << SIG_STEP_BITS);
  return t[i] + shr((t[i + 1] - t[i]) * f, SIG_STEP_BITS);
}

/** One forward pass from zero state. `obs` is Q12, length 15. */
export function forward(p: PolicyFile, obs: readonly number[]): PolicyOut {
  const H = p.hidden;
  let x = matVec(p.enc, H, OBS, obs);
  for (let l = 0; l < p.layers; l++) {
    const c = matVec(p.mingru[l], 3 * H, H, x);
    const next = new Array<number>(H);
    for (let i = 0; i < H; i++) {
      const hidden = c[i];
      const z = sig(p.sigmoid, c[H + i]);
      const ht = hidden >= 0 ? hidden + ONE / 2 : sig(p.sigmoid, hidden);
      const h = shr(ht * z, FRAC); // state is 0: h = ht * z
      const s = sig(p.sigmoid, c[2 * H + i]);
      next[i] = shr(s * h + (ONE - s) * x[i], FRAC);
    }
    x = next;
  }
  const out = matVec(p.dec, ACTIONS + 1, H, x);
  return { logits: out.slice(0, ACTIONS), value: out[ACTIONS] };
}

/**
 * Observation as the trainer builds it (rl/gebeta/gebeta.h): own six pits,
 * own store, opponent six pits, opponent store, extra-turn flag. `board` is the
 * 14-slot engine board (seat 0 pits 0-5, store 6, seat 1 pits 7-12, store 13).
 */
export function observe(board: readonly number[], seat: 0 | 1, extra: boolean, totalSeeds = 48): number[] {
  const own = seat === 0 ? 0 : 7;
  const opp = seat === 0 ? 7 : 0;
  const o = new Array<number>(OBS);
  const scale = (n: number) => Math.floor((n * ONE + totalSeeds / 2) / totalSeeds);
  for (let i = 0; i < 7; i++) {
    o[i] = scale(board[own + i]);
    o[7 + i] = scale(board[opp + i]);
  }
  o[14] = extra ? ONE : 0;
  return o;
}

/** Highest legal logit; ties go to the lowest pit. Throws when nothing is legal. */
export function pickPit(out: PolicyOut, legal: readonly number[]): number {
  let best = -1;
  for (const pit of [...legal].sort((a, b) => a - b)) {
    if (best < 0 || out.logits[pit] > out.logits[best]) best = pit;
  }
  if (best < 0) throw new Error("policy: no legal pit");
  return best;
}
